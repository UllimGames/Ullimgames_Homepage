/**
 * Where wishes are stored and shared. The page only calls WishBackend.*, never the database directly.
 *
 *   WishBackend.recent(limit)          → Promise<wish[]>  newest first; the array's .total = all wishes kept
 *   WishBackend.random()               → Promise<wish|null>
 *   WishBackend.send(card)             → Promise<wish>    rejects with Error(code) (empty, long, contact, language, spam, rate, network)
 *   WishBackend.report(id, reason)     → Promise
 *   WishBackend.listen(handlers)       handlers: onWish(wish), onHide(id), onPresence(n), onStatus("live" | "connecting" | "offline")
 *
 * wish = { id, text, name, art, paper, seal, region, lang, created }
 *
 * Two adapters:
 *   firebase  the live service (Firebase Realtime Database, project in /js/firebase-config.js,
 *             rules in /database.rules.json). Used everywhere, including localhost.
 *   local     the old test server (tools/dev_server.py). Open the page with ?backend=local to use it.
 *
 * Firebase's free plan allows 100 live connections at once. Visitors beyond that cannot open a live
 * connection; after a few seconds they switch to "polling": the page asks for new wishes every
 * POLL_MS over plain HTTPS (that costs download volume only). Writes always go over HTTPS too, so
 * sending a wish works for everyone.
 */
(function () {
    "use strict";

    var MAX_TEXT = 140, MAX_NAME = 16;
    var POLL_MS = 120000;          // overflow visitors look for new wishes this often
    var LIVE_WAIT_MS = 9000;       // no live connection within this time → polling
    var SEND_GAP_MS = 10000;       // one wish per 10 s (the database rules enforce the same)
    var HIDE_AT_REPORTS = 3;       // a wish hides itself after this many different reporters

    function clientId() {
        var key = "ullim-wish-client";
        try {
            var id = localStorage.getItem(key);
            if (!id) {
                id = Array.from(crypto.getRandomValues(new Uint8Array(12)), function (n) {
                    return ("0" + n.toString(16)).slice(-2);
                }).join("");
                localStorage.setItem(key, id);
            }
            return id;
        } catch (e) {
            return "anon-" + Math.random().toString(36).slice(2, 12);
        }
    }

    // ---------- wish text rules (same as tools/wish_filter.py) ----------
    var URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|kr|co|me|gg|ly|xyz|shop|link)\b)/i;
    var EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/;
    var PHONE_RE = /\d{2,4}[\s\-.]\d{3,4}[\s\-.]\d{4}|\d{10,}/;
    var REPEAT_RE = /(.)\1{7,}/u;
    var SQUASHED_WORDS = [
        "시발", "씨발", "씨빨", "ㅅㅂ", "ㅆㅂ", "병신", "ㅂㅅ", "개새끼", "개세끼", "좆", "존나", "졸라",
        "니애미", "느금마", "미친놈", "미친년", "썅", "꺼져", "섹스", "야동",
        "fuck", "fuk", "shit", "bitch", "cunt", "nigger", "nigga", "faggot", "porn", "asshole", "motherfucker",
        "죽어버려", "자살"
    ];
    var WHOLE_RE = /\b(ass|sex|dick|cock|pussy|slut|whore|kys)\b/i;

    // Control characters and invisible formatting characters (zero-width spaces, direction marks, ...).
    var INVISIBLE_RE = new RegExp("[\\u0000-\\u0009\\u000B-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\uFEFF]", "g");

    function clean(value, limit) {
        if (typeof value !== "string") return "";
        value = value.normalize("NFC")
            .replace(INVISIBLE_RE, "")
            .replace(/[ \t]+/g, " ")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
        return value.length <= limit ? value : value.slice(0, limit + 1);
    }

    function checkWish(text, name) {
        text = clean(text, MAX_TEXT);
        name = clean(name, MAX_NAME).replace(/\n/g, " ");
        var joined = text + " " + name, squashed = joined.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")   /* letters and digits of every script stay */;
        var error = null;
        if (!text) error = "empty";
        else if (text.length > MAX_TEXT || name.length > MAX_NAME) error = "long";
        else if (URL_RE.test(joined) || EMAIL_RE.test(joined) || PHONE_RE.test(joined)) error = "contact";
        else if (SQUASHED_WORDS.some(function (w) { return squashed.indexOf(w) >= 0; }) || WHOLE_RE.test(joined)) error = "language";
        else if (REPEAT_RE.test(joined)) error = "spam";
        return { text: text, name: name, error: error };
    }

    function koreanDay() {
        try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()); }
        catch (e) { return new Date().toISOString().slice(0, 10); }
    }

    function int(value, low, high) {
        value = Math.round(Number(value));
        return value >= low && value <= high ? value : 0;
    }

    // ---------- Firebase (live service) ----------
    function makeFirebase(config) {
        firebase.initializeApp(config);
        var db = firebase.database(), auth = firebase.auth();
        var URL = config.databaseURL.replace(/\/$/, "");
        var moderation = {}, reportCount = {};   // id → "hide"/"show", id → number
        var lastSend = 0, polling = false, seen = {};   // seen: wish IDs already shown while polling

        // Every visitor signs in anonymously (no account, no personal data): the rules use this ID
        // to allow one wish per 10 seconds and one report per wish.
        var signedIn = new Promise(function (resolve) {
            var off = auth.onAuthStateChanged(function (user) { if (user) { off(); resolve(user); } });
            auth.signInAnonymously().catch(function () { resolve(null); });
        });

        function toWish(id, v) {
            if (!v || typeof v.text !== "string") return null;
            return { id: id, text: v.text, name: v.name || "", art: v.art || 0, paper: v.paper || 0, seal: v.seal || 0,
                region: v.region || "", lang: v.lang || "", created: v.created || 0 };
        }

        function hidden(id) {
            if (moderation[id] === "hide") return true;
            if (moderation[id] === "show") return false;
            return (reportCount[id] || 0) >= HIDE_AT_REPORTS;
        }

        function getJSON(path, query) {
            return fetch(URL + "/" + path + ".json" + (query ? "?" + query : ""), { cache: "no-store" })
                .then(function (r) { if (!r.ok) throw new Error("network"); return r.json(); });
        }

        // Moderation state is small (only wishes someone reported or the admin touched): load it first.
        var modLoaded = null;
        function loadModeration() {
            if (!modLoaded) {
                modLoaded = Promise.all([getJSON("moderation"), getJSON("reportCount")]).then(function (r) {
                    moderation = r[0] || {};
                    reportCount = r[1] || {};
                }).catch(function () {});
            }
            return modLoaded;
        }

        function listFrom(obj) {
            return Object.keys(obj || {}).map(function (k) { return toWish(k, obj[k]); })
                .filter(function (w) { return w && !hidden(w.id); })
                .sort(function (a, b) { return b.created - a.created; });
        }

        // Writes go over HTTPS with the visitor's anonymous token (works even when the live
        // connection limit is full). Several paths change together, or not at all.
        function patch(changes) {
            return signedIn.then(function (user) {
                if (!user) throw new Error("network");
                return user.getIdToken();
            }).then(function (token) {
                return fetch(URL + "/.json?auth=" + encodeURIComponent(token), {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(changes)
                });
            }).then(function (r) {
                if (r.status === 401 || r.status === 403) throw new Error("denied");
                if (!r.ok) throw new Error("network");
                return r.json();
            });
        }

        var TS = { ".sv": "timestamp" }, PLUS_ONE = { ".sv": { "increment": 1 } };

        return {
            name: "firebase",

            recent: function (limit) {
                limit = limit || 30;
                return loadModeration().then(function () {
                    return Promise.all([
                        getJSON("wishes", 'orderBy="$key"&limitToLast=' + (limit + 10)),
                        getJSON("stats/total").catch(function () { return null; })
                    ]);
                }).then(function (r) {
                    var list = listFrom(r[0]).slice(0, limit);
                    list.total = typeof r[1] === "number" ? r[1] : list.length;
                    return list;
                });
            },

            random: function () {
                return loadModeration().then(function () {
                    return getJSON("wishes", 'orderBy="$key"&limitToFirst=1');
                }).then(function (first) {
                    var keys = Object.keys(first || {});
                    if (!keys.length) return null;
                    var from = first[keys[0]].created || 0, span = Date.now() - from;
                    // Pick a random moment between the first wish and now; take the first wish after it.
                    var at = Math.floor(from + Math.random() * span);
                    return getJSON("wishes", 'orderBy="created"&startAt=' + at + "&limitToFirst=5").then(function (d) {
                        var list = listFrom(d);
                        if (list.length) return list[list.length - 1];
                        return listFrom(first)[0] || null;
                    });
                });
            },

            send: function (card) {
                var c = checkWish(card.text, card.name || "");
                if (c.error) return Promise.reject(new Error(c.error));
                var wait = SEND_GAP_MS - (Date.now() - lastSend);
                if (wait > 0) {
                    var e = new Error("rate");
                    e.wait = Math.ceil(wait / 1000);
                    return Promise.reject(e);
                }
                return signedIn.then(function (user) {
                    if (!user) throw new Error("network");
                    var id = db.ref("wishes").push().key;          // time-ordered ID, made on this device
                    var region = /^[A-Z]{2}$/.test(card.region || "") ? card.region : "";
                    var data = {
                        text: c.text, name: c.name,
                        art: int(card.art, 0, 7), paper: int(card.paper, 0, 5), seal: int(card.seal, 0, 5),
                        region: region, lang: /^[a-z]{2}$/.test(card.lang || "") ? card.lang : "",
                        created: TS, uid: user.uid
                    };
                    var changes = {};
                    changes["wishes/" + id] = data;
                    changes["rate/" + user.uid] = TS;
                    changes["stats/total"] = PLUS_ONE;
                    if (region) changes["stats/region/" + region] = PLUS_ONE;
                    changes["stats/day/" + koreanDay()] = PLUS_ONE;      // wishes per day (admin charts)
                    return patch(changes).then(function () {
                        lastSend = Date.now();
                        var w = toWish(id, Object.assign({}, data, { created: Date.now() }));
                        if (polling) seen[id] = true;
                        return w;
                    }).catch(function (err) {
                        if (err.message === "denied") {     // the rules said no: almost always "too soon"
                            var e2 = new Error("rate");
                            e2.wait = 10;
                            throw e2;
                        }
                        throw err;
                    });
                });
            },

            report: function (id, reason) {
                return signedIn.then(function (user) {
                    if (!user) return;
                    var changes = {};
                    changes["reports/" + id + "/" + user.uid] = reason;
                    changes["reportCount/" + id] = PLUS_ONE;
                    return patch(changes).catch(function () {});   // already reported → nothing to do
                });
            },

            listen: function (h) {
                var startKey = db.ref("wishes").push().key;      // only wishes made from now on are "new"
                var live = false;

                function hideCheck(id) { if (hidden(id)) h.onHide && h.onHide(id); }

                // Live connection (up to 100 visitors at once on the free plan).
                h.onStatus && h.onStatus("connecting");
                db.ref(".info/connected").on("value", function (s) {
                    if (polling) return;
                    if (s.val() === true) { live = true; h.onStatus && h.onStatus("live"); }
                    else if (live) h.onStatus && h.onStatus("connecting");
                });

                db.ref("wishes").orderByKey().startAt(startKey).on("child_added", function (s) {
                    var w = toWish(s.key, s.val());
                    if (w && !hidden(w.id)) h.onWish && h.onWish(w);
                });
                db.ref("moderation").on("child_added", function (s) { moderation[s.key] = s.val(); hideCheck(s.key); });
                db.ref("moderation").on("child_changed", function (s) { moderation[s.key] = s.val(); hideCheck(s.key); });
                db.ref("reportCount").on("child_added", function (s) { reportCount[s.key] = s.val(); hideCheck(s.key); });
                db.ref("reportCount").on("child_changed", function (s) { reportCount[s.key] = s.val(); hideCheck(s.key); });
                db.ref("presence").on("value", function (s) { h.onPresence && h.onPresence(Math.max(1, s.numChildren())); });

                signedIn.then(function (user) {
                    if (!user) return;
                    var me = db.ref("presence/" + user.uid);
                    db.ref(".info/connected").on("value", function (s) {
                        if (s.val() !== true) return;
                        me.onDisconnect().remove().then(function () { me.set(true); });
                    });
                });

                // No live connection after a while (limit full or blocked network): switch to polling.
                setTimeout(function () {
                    if (live) return;
                    polling = true;
                    db.goOffline();
                    h.onStatus && h.onStatus("live");
                    var lastKey = startKey;
                    (function poll() {
                        Promise.all([
                            getJSON("wishes", 'orderBy="$key"&startAt="' + lastKey + '"&limitToFirst=20'),
                            getJSON("moderation"), getJSON("reportCount")
                        ]).then(function (r) {
                            moderation = r[1] || {};
                            reportCount = r[2] || {};
                            Object.keys(moderation).concat(Object.keys(reportCount)).forEach(hideCheck);
                            Object.keys(r[0] || {}).sort().forEach(function (k) {
                                if (k > lastKey) lastKey = k;
                                if (seen[k]) return;
                                seen[k] = true;
                                var w = toWish(k, r[0][k]);
                                if (w && !hidden(w.id)) h.onWish && h.onWish(w);
                            });
                        }).catch(function () {}).then(function () { setTimeout(poll, POLL_MS); });
                    })();
                }, LIVE_WAIT_MS);
            }
        };
    }

    // ---------- Local test server (tools/dev_server.py), only with ?backend=local ----------
    var local = {
        name: "local",

        recent: function (limit) {
            return fetch("/api/wish/recent?limit=" + (limit || 30), { cache: "no-store" })
                .then(function (r) { return r.json(); })
                .then(function (d) {
                    var list = d.wishes || [];
                    list.total = typeof d.total === "number" ? d.total : list.length;   // every wish ever kept
                    return list;
                });
        },

        random: function () {
            return fetch("/api/wish/random", { cache: "no-store" })
                .then(function (r) { return r.json(); })
                .then(function (d) { return d.wish || null; });
        },

        send: function (card) {
            var body = Object.assign({ client: clientId() }, card);
            return fetch("/api/wish", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body)
            }).catch(function () {
                throw new Error("network");
            }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) {
                    if (r.ok && d.wish) return d.wish;
                    var err = new Error(d.error || "network");
                    err.wait = d.wait;
                    throw err;
                });
            });
        },

        report: function (id, reason) {
            return fetch("/api/wish/report", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: id, reason: reason, client: clientId() })
            });
        },

        listen: function (h) {
            var source = null;
            var retry = null;

            function open() {
                h.onStatus && h.onStatus("connecting");
                source = new EventSource("/api/wish/stream");
                source.addEventListener("hello", function (e) {
                    h.onStatus && h.onStatus("live");
                    h.onPresence && h.onPresence(JSON.parse(e.data).online);
                });
                source.addEventListener("presence", function (e) {
                    h.onPresence && h.onPresence(JSON.parse(e.data).online);
                });
                source.addEventListener("wish", function (e) {
                    h.onWish && h.onWish(JSON.parse(e.data).wish);
                });
                source.addEventListener("hide", function (e) {
                    h.onHide && h.onHide(JSON.parse(e.data).id);
                });
                source.onerror = function () {
                    h.onStatus && h.onStatus("offline");
                    source.close();
                    clearTimeout(retry);
                    retry = setTimeout(open, 4000);
                };
            }

            open();
            // Leaving the page closes the stream so the head count drops quickly.
            window.addEventListener("pagehide", function () { if (source) source.close(); });
        }
    };

    var useLocal = /[?&]backend=local\b/.test(location.search) || !window.firebase || !window.ULLIM_FIREBASE;
    window.WishBackend = useLocal ? local : makeFirebase(window.ULLIM_FIREBASE);
    window.WishBackend.clientId = clientId;
    window.WishBackend.checkWish = checkWish;
})();
