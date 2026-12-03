/**
 * Where wishes are stored and shared. The page only calls WishBackend.*, never the database directly.
 *
 *   WishBackend.recent(limit)          → Promise<wish[]>  newest first; the array's .total = all wishes kept
 *   WishBackend.random()               → Promise<wish|null>
 *   WishBackend.send(card)             → Promise<wish>    rejects with Error(code) (empty, long, contact, language, spam, rate, network)
 *   WishBackend.report(id, reason)     → Promise
 *   WishBackend.listen(handlers)       handlers: onWish(wish), onHide(id), onPresence(n), onStatus("live" | "connecting" | "offline")
 *   WishBackend.mine()                → Promise<wish[]>  wishes this browser wrote (newest first)
 *   WishBackend.likeState(id)          → Promise<{ count, mine }>
 *   WishBackend.like(id, on)           → Promise<count>   add (on = true) or take back this visitor's like
 *   WishBackend.stats()                → Promise<{ total, region: {KR: n}, topic: {family: n}, top: [wish + likes] }>
 *   WishBackend.topicsOf(text)         → ["family", "money", …]   (keyword guess, see TOPICS)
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

    // ---------- what a wish is about (keyword guess; Claude re-checks the list now and then) ----------
    // Keys are stored with each wish and counted in stats/topic. Words are matched inside the lower-cased text.
    var TOPICS = [
        { id: "family", words: ["가족", "엄마", "아빠", "부모", "어머니", "아버지", "할머니", "할아버지", "동생", "언니", "오빠", "누나", "형", "아들", "딸", "아이들", "건강", "아프지", "아프지 않", "장수", "무병", "family", "mom", "dad", "mother", "father", "parents", "grandma", "grandpa", "kids", "children", "health", "healthy", "家族", "健康", "お母さん", "お父さん", "家人", "身体", "familia", "salud", "famille", "santé", "familie", "gesund", "família", "saúde"] },
        { id: "money", words: ["돈", "부자", "로또", "복권", "억", "월급", "연봉", "대박", "재산", "주식", "코인", "money", "rich", "lottery", "lotto", "wealth", "millionaire", "salary", "お金", "金持ち", "宝くじ", "钱", "发财", "彩票", "dinero", "rico", "lotería", "argent", "riche", "geld", "reich", "dinheiro", "rico"] },
        { id: "love", words: ["사랑", "연애", "여자친구", "남자친구", "여친", "남친", "결혼", "커플", "애인", "짝", "고백", "love", "girlfriend", "boyfriend", "marry", "married", "wedding", "crush", "partner", "恋人", "彼女", "彼氏", "結婚", "恋愛", "爱情", "女朋友", "男朋友", "结婚", "amor", "novia", "novio", "boda", "amour", "mariage", "liebe", "freundin", "freund", "hochzeit", "namorada", "namorado", "casamento"] },
        { id: "study", words: ["합격", "시험", "수능", "대학", "취업", "취직", "승진", "자격증", "공부", "성적", "면접", "이직", "pass", "exam", "college", "university", "job", "promotion", "interview", "grades", "school", "合格", "試験", "就職", "受験", "考试", "大学", "工作", "examen", "trabajo", "universidad", "emploi", "prüfung", "arbeit", "prova", "emprego", "faculdade"] },
        { id: "gift", words: ["갖고 싶", "가지고 싶", "사고 싶", "받고 싶", "선물", "아이폰", "갤럭시", "닌텐도", "플스", "게임기", "노트북", "강아지", "고양이", "want a", "i want", "wish for a", "gift", "present", "iphone", "nintendo", "playstation", "ps5", "puppy", "kitten", "欲しい", "プレゼント", "想要", "礼物", "regalo", "cadeau", "geschenk", "presente"] },
        { id: "peace", words: ["평화", "전쟁", "세계", "세상", "지구", "모두가 행복", "모두 행복", "peace", "war", "world", "everyone happy", "planet", "平和", "世界", "和平", "paz", "mundo", "paix", "monde", "frieden", "welt"] }
    ];

    function topicsOf(text) {
        var s = " " + String(text || "").toLowerCase() + " ";
        var found = TOPICS.filter(function (t) {
            return t.words.some(function (w) { return s.indexOf(w) >= 0; });
        }).map(function (t) { return t.id; });
        return found.length ? found.slice(0, 3) : ["other"];
    }

    function int(value, low, high) {
        value = Math.round(Number(value));
        return value >= low && value <= high ? value : 0;
    }

    // Rough kind of device and app, saved with each like so the admin can spot one person faking many likes
    // (many likes from one kind of device in a few minutes). Nothing that identifies a person.
    function deviceInfo() {
        var ua = navigator.userAgent || "";
        var d = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios"
            : /Android/.test(ua) ? "android" : /Windows|Macintosh|Linux|CrOS/.test(ua) ? "pc" : "other";
        var b = /Instagram/i.test(ua) ? "instagram" : /KAKAOTALK/i.test(ua) ? "kakao" : /FBAN|FBAV|FB_IAB/.test(ua) ? "facebook"
            : /Barcelona|Threads/i.test(ua) ? "threads" : /NAVER/.test(ua) ? "naver" : "browser";
        return { d: d, b: b };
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
                region: v.region || "", lang: v.lang || "", created: v.created || 0, topics: v.topics || "" };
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

            // Wishes this visitor wrote (same anonymous ID: the same browser, even after it was closed),
            // newest first. Works for wishes written before the browser started remembering them.
            mine: function () {
                return signedIn.then(function (user) {
                    if (!user) return [];
                    return loadModeration().then(function () {
                        return getJSON("wishes", 'orderBy="uid"&equalTo=' + encodeURIComponent(JSON.stringify(user.uid)) + "&limitToLast=20");
                    }).then(listFrom);
                }).catch(function () { return []; });
            },

            getWish: function (id) {
                if (!/^[A-Za-z0-9_-]{6,40}$/.test(id || "")) return Promise.resolve(null);
                return loadModeration().then(function () { return getJSON("wishes/" + id); }).then(function (v) {
                    var w = toWish(id, v);
                    return w && !hidden(id) ? w : null;
                }).catch(function () { return null; });
            },

            random: function () {
                return loadModeration().then(function () {
                    return Promise.all([
                        getJSON("wishes", 'orderBy="$key"&limitToFirst=1'),
                        getJSON("wishes", 'orderBy="$key"&limitToLast=1')
                    ]);
                }).then(function (ends) {
                    var first = ends[0], last = ends[1];
                    var keys = Object.keys(first || {}), lastKeys = Object.keys(last || {});
                    if (!keys.length) return null;
                    var from = first[keys[0]].created || 0;
                    var to = lastKeys.length ? (last[lastKeys[0]].created || from) : from;
                    // Pick a random moment between the first and the newest wish; take the first wish after it.
                    var at = Math.floor(from + Math.random() * Math.max(0, to - from));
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
                        created: TS, uid: user.uid,
                        topics: topicsOf(c.text).join(",")
                    };
                    var changes = {};
                    changes["wishes/" + id] = data;
                    changes["rate/" + user.uid] = TS;
                    changes["stats/total"] = PLUS_ONE;
                    if (region) changes["stats/region/" + region] = PLUS_ONE;
                    changes["stats/day/" + koreanDay()] = PLUS_ONE;      // wishes per day (admin charts)
                    data.topics.split(",").forEach(function (t) { changes["stats/topic/" + t] = PLUS_ONE; });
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

            likeState: function (id) {
                return Promise.all([
                    getJSON("likeCount/" + id).catch(function () { return 0; }),
                    signedIn.then(function (user) {
                        if (!user) return false;
                        return db.ref("likes/" + id + "/" + user.uid).once("value").then(function (s) { return s.val() === true; }).catch(function () { return false; });
                    })
                ]).then(function (r) { return { count: r[0] || 0, mine: r[1] }; });
            },

            like: function (id, on) {
                return signedIn.then(function (user) {
                    if (!user) throw new Error("network");
                    var changes = {};
                    changes["likes/" + id + "/" + user.uid] = on ? true : null;
                    var info = deviceInfo();
                    changes["likeLog/" + id + "/" + user.uid] = on ? { d: info.d, b: info.b, t: TS } : null;
                    changes["likeCount/" + id] = { ".sv": { "increment": on ? 1 : -1 } };
                    return patch(changes);
                }).then(function () { return getJSON("likeCount/" + id); });
            },

            stats: function () {
                return Promise.all([getJSON("stats"), getJSON("likeCount"), loadModeration()]).then(function (r) {
                    var st = r[0] || {}, likes = r[1] || {};
                    var ids = Object.keys(likes).filter(function (id) { return likes[id] > 0 && !hidden(id); })
                        .sort(function (a, b) { return likes[b] - likes[a]; }).slice(0, 40);
                    return Promise.all(ids.map(function (id) {
                        return getJSON("wishes/" + id).then(function (v) {
                            var w = toWish(id, v);
                            if (w) w.likes = likes[id];
                            return w;
                        }).catch(function () { return null; });
                    })).then(function (top) {
                        return { total: st.total || 0, region: st.region || {}, topic: st.topic || {}, top: top.filter(Boolean) };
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

    // The local test server has no likes or stats: harmless stand-ins.
    local.getWish = function (id) {
        return local.recent(100).then(function (list) { return list.filter(function (w) { return w.id === id; })[0] || null; });
    };
    local.mine = function () { return Promise.resolve([]); };
    local.likeState = function () { return Promise.resolve({ count: 0, mine: false }); };
    local.like = function (id, on) { return Promise.resolve(on ? 1 : 0); };
    // Local stats: counted from the local wishes (for filming with sample data).
    local.stats = function () {
        return local.recent(100).then(function (list) {
            var region = {}, topic = {};
            list.forEach(function (w) {
                if (w.region) region[w.region] = (region[w.region] || 0) + 1;
                topicsOf(w.text).forEach(function (t) { topic[t] = (topic[t] || 0) + 1; });
            });
            return { total: list.total || list.length, region: region, topic: topic, top: [] };
        });
    };

    var useLocal = /[?&]backend=local\b/.test(location.search) || !window.firebase || !window.ULLIM_FIREBASE;
    window.WishBackend = useLocal ? local : makeFirebase(window.ULLIM_FIREBASE);
    window.WishBackend.clientId = clientId;
    window.WishBackend.checkWish = checkWish;
    window.WishBackend.topicsOf = topicsOf;
})();
