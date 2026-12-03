/**
 * Wish tree flow: write a card, send it, read wishes, report, live head count.
 * Effects are in wish-scene.js, storage in wish-backend.js, text in wish-i18n.js.
 */
(function () {
    "use strict";

    var t = WishI18n.t;
    var api = WishBackend;
    var MAX_TEXT = 140;
    var RECENT = 30;               // how many newest wishes keep falling
    var REPORTED_KEY = "ullim-wish-reported";

    var $ = function (id) { return document.getElementById(id); };
    var reported = loadReported();
    var draft = { art: 0, paper: 0, seal: 0, text: "", name: "" };
    var reading = null;
    var online = 0;
    var status = "connecting";
    var holdUntil = 0;             // while my own card flies, live wishes wait so mine lands first

    function loadReported() {
        try { return JSON.parse(localStorage.getItem(REPORTED_KEY)) || []; } catch (e) { return []; }
    }
    function saveReported() {
        try { localStorage.setItem(REPORTED_KEY, JSON.stringify(reported.slice(-300))); } catch (e) {}
    }
    function allowed(w) { return w && reported.indexOf(w.id) === -1; }

    // ---------- toast ----------
    var toastTimer = null;
    function toast(message) {
        var el = $("wishToast");
        el.textContent = message;
        el.classList.add("is-on");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.classList.remove("is-on"); }, 3600);
    }

    // ---------- head count ----------
    function renderPresence() {
        var el = $("wishPresenceText");
        var box = $("wishPresence");
        var count = $("wishPresenceCount");
        box.dataset.state = status;
        if (status === "live") {
            el.textContent = online <= 1 ? t("presenceOne") : t("presence", { n: online.toLocaleString(WishI18n.lang) });
            count.textContent = Math.max(1, online).toLocaleString(WishI18n.lang);
        } else {
            el.textContent = t(status === "offline" ? "offline" : "connecting");
            count.textContent = status === "offline" ? "–" : "·";
        }
        box.setAttribute("aria-label", el.textContent);
    }

    // ---------- compose ----------
    var compose = $("composeDialog");
    var preview = null;

    // Three rows of choices: picture, background paper, wax seal.
    var PICKERS = [
        { key: "art", box: "artPicker", list: function () { return WishArt.ARTS; } },
        { key: "paper", box: "paperPicker", list: function () { return WishArt.PAPERS; } },
        { key: "seal", box: "sealPicker", list: function () { return WishArt.SEALS; } }
    ];

    function buildPickers() {
        PICKERS.forEach(function (p) {
            var box = $(p.box);
            box.replaceChildren();
            p.list().forEach(function (item, i) {
                var label = document.createElement("label");
                label.className = "pick pick--" + p.key;
                var input = document.createElement("input");
                input.type = "radio";
                input.name = "wish-" + p.key;
                input.value = String(i);
                input.checked = draft[p.key] === i;
                input.setAttribute("aria-label", item.name);
                label.append(input, WishCard.swatch(p.key, i));
                box.append(label);
            });
        });
    }

    function refreshPreview() {
        var wish = {
            text: draft.text || t("textPh"),
            name: draft.name,
            art: draft.art,
            paper: draft.paper,
            seal: draft.seal,
            region: WishI18n.region()
        };
        if (!preview) {
            preview = WishCard.build(wish, "preview");
            $("composePreview").replaceChildren(preview);
        } else {
            WishCard.update(preview, wish);
        }
        preview.classList.toggle("is-placeholder", !draft.text);
        $("wishCount").textContent = draft.text.length + " / " + MAX_TEXT;
    }

    function openCompose() {
        $("composeError").textContent = "";
        buildPickers();
        refreshPreview();
        compose.showModal();
        // On phones, start at the top so the card preview is visible; the keyboard would push it away.
        if (window.innerWidth > 760) setTimeout(function () { $("wishText").focus(); }, 30);
        else compose.scrollTop = 0;
    }

    function setSending(on) {
        var btn = $("composeSend");
        btn.disabled = on;
        btn.textContent = t(on ? "sending" : "send");
    }

    function errorText(err) {
        var map = { empty: "errEmpty", long: "errLong", contact: "errContact", language: "errLanguage", spam: "errSpam", rate: "errRate" };
        var key = map[err.message] || "errNetwork";
        return t(key, { s: err.wait || 10 });
    }

    function track(name, params) { if (window.ullimTrack) ullimTrack(name, params); }   // visit statistics (/js/analytics.js)

    function sendWish(event) {
        event.preventDefault();
        var text = draft.text.trim();
        if (!text) { $("composeError").textContent = t("errEmpty"); return; }
        if (text.length > MAX_TEXT) { $("composeError").textContent = t("errLong"); return; }
        setSending(true);
        holdUntil = Date.now() + 2600;
        $("composeError").textContent = "";
        api.send({
            text: text,
            name: draft.name.trim(),
            art: draft.art,
            paper: draft.paper,
            seal: draft.seal,
            region: WishI18n.region(),
            lang: WishI18n.lang
        }).then(function (wish) {
            track("wish_sent", { wish_region: WishI18n.region(), wish_lang: WishI18n.lang, art: draft.art });
            if (!known.some(function (k) { return k.id === wish.id; })) known.unshift(wish);
            rememberMine(wish);
            flyToTree(function () {
                WishScene.addWish(wish);
                toast(t("sent"));
            });
            draft.text = "";
            $("wishText").value = "";
        }).catch(function (err) {
            $("composeError").textContent = errorText(err);
        }).then(function () {
            setSending(false);
        });
    }

    // The card lifts, glows and melts into a ball of light, which flies to the star on the tree.
    function flyToTree(done) {
        var from = preview.getBoundingClientRect();
        var ghost = preview.cloneNode(true);
        ghost.classList.add("wcard-ghost");
        ghost.style.left = from.left + "px";
        ghost.style.top = from.top + "px";
        ghost.style.width = from.width + "px";
        ghost.style.height = from.height + "px";
        document.body.append(ghost);
        compose.close();

        var center = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
        function arrive() {
            WishScene.celebrate();
            done();
        }
        if (WishScene.reduceMotion || !ghost.animate) {
            ghost.remove();
            arrive();
            return;
        }
        var lift = ghost.animate([
            { transform: "translateY(0) scale(1) rotateY(0)", filter: "brightness(1)", opacity: 1 },
            { transform: "translateY(-30px) scale(.92) rotateY(-12deg)", filter: "brightness(1.15)", opacity: 1, offset: 0.45 },
            { transform: "translateY(-50px) scale(.25) rotateY(160deg)", filter: "brightness(3) blur(2px)", opacity: 0 }
        ], { duration: 900, easing: "cubic-bezier(.5,0,.6,1)", fill: "forwards" });
        lift.onfinish = function () {
            ghost.remove();
            WishScene.orb({ x: center.x, y: center.y - 50 }, WishScene.starPoint(), arrive);
        };
    }

    // ---------- reader + report ----------
    var reader = $("readDialog");

    function openReader(wish, titleKey) {
        reading = wish;
        $("readTitle").textContent = t(titleKey);
        $("readCard").replaceChildren(WishCard.build(wish, "large"));
        var date = new Date(wish.created);
        $("readDate").textContent = isNaN(date) ? "" : date.toLocaleDateString(WishI18n.lang, { month: "long", day: "numeric" });
        $("readDate").dateTime = isNaN(date) ? "" : date.toISOString();
        $("readView").hidden = false;
        $("reportView").hidden = true;
        $("reportForm").reset();
        $("reportSend").disabled = true;
        if (!reader.open) reader.showModal();
        showLikes(wish.id);
    }

    // ---------- sharing ----------
    var SITE = location.origin + "/play/christmas-zone/";
    function share(url, text, kind) {
        track(kind);
        var data = { title: t("pageTitle"), text: text, url: url };
        if (navigator.share) {
            navigator.share(data).catch(function () {});
            return;
        }
        var copy = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(url) : Promise.reject();
        copy.then(function () { toast(t("copied")); }).catch(function () { window.prompt(t("copyPrompt"), url); });
    }
    function shareWish() {
        if (!reading) return;
        share(SITE + "?wish=" + encodeURIComponent(reading.id), t("shareWishText"), "wish_share");
    }
    function shareSite() { share(SITE, t("shareText"), "site_share"); }

    // A shared link (?wish=ID) opens that wish right away.
    function openSharedWish() {
        var m = /[?&]wish=([A-Za-z0-9_-]{6,40})/.exec(location.search);
        if (!m || !api.getWish) return false;
        api.getWish(m[1]).then(function (w) {
            if (w && allowed(w)) openReader(w, "sharedWish");
            else toast(t("sharedGone"));
        });
        return true;
    }

    // ---------- likes ----------
    var likeBusy = false;
    function paintLike(state) {
        $("likeCount").textContent = (state.count || 0).toLocaleString(WishI18n.lang);
        $("likeBtn").setAttribute("aria-pressed", state.mine ? "true" : "false");
        $("likeBtn").classList.toggle("is-on", !!state.mine);
    }
    function showLikes(id) {
        paintLike({ count: 0, mine: false });
        api.likeState(id).then(function (s) { if (reading && reading.id === id) paintLike(s); }).catch(function () {});
    }
    function toggleLike() {
        if (!reading || likeBusy) return;
        var id = reading.id, on = $("likeBtn").getAttribute("aria-pressed") !== "true";
        var before = Number(($("likeCount").textContent || "0").replace(/[^0-9]/g, "")) || 0;
        likeBusy = true;
        paintLike({ count: Math.max(0, before + (on ? 1 : -1)), mine: on });     // show it right away
        if (on) {
            var r = $("likeBtn").getBoundingClientRect();
            WishScene.sparkle(r.left + r.width / 2, r.top + r.height / 2, 8);
            track("wish_like");
        }
        api.like(id, on).then(function (count) {
            if (reading && reading.id === id) paintLike({ count: count || 0, mine: on });
        }).catch(function () {
            if (reading && reading.id === id) paintLike({ count: before, mine: !on });
        }).then(function () { likeBusy = false; });
    }

    // ---------- the tree: stats board ----------
    var TOPIC_ICONS = { family: "👨‍👩‍👧", money: "💰", love: "💕", study: "🎓", gift: "🎁", peace: "🕊️", other: "✨" };
    var FLAG_URL = "https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/";

    // Stats board state: which tab, topic order, and the filters of the liked list.
    var stats = null, statsTab = "countries", topicOrder = "desc", likedRegion = "all", likedTopic = "all";

    function bars(list, rows, unit) {
        list.className = "stats-list stats-bars";
        if (!rows.length) { empty(list, t("statsNone")); return; }
        var max = Math.max.apply(null, rows.map(function (r) { return r.n; })) || 1;
        rows.forEach(function (r) {
            var li = document.createElement("li");
            var name = document.createElement("span");
            name.className = "stats-name";
            if (r.flag) name.append(flagImg(r.flag));
            if (r.icon) name.append(r.icon + " ");
            name.append(r.label);
            var track = document.createElement("span");
            track.className = "stats-track";
            var fill = document.createElement("span");
            fill.className = "stats-fill";
            fill.style.width = Math.max(4, r.n / max * 100).toFixed(1) + "%";
            track.append(fill);
            var val = document.createElement("span");
            val.className = "stats-val";
            val.textContent = r.text || r.n.toLocaleString(WishI18n.lang) + unit;
            li.append(name, track, val);
            list.append(li);
        });
    }

    function flagImg(code) {
        var img = document.createElement("img");
        img.src = FLAG_URL + code.toLowerCase() + ".svg";
        img.alt = "";
        img.onerror = function () { img.remove(); };
        return img;
    }

    function empty(list, text) {
        var none = document.createElement("li");
        none.className = "stats-empty";
        none.textContent = text;
        list.append(none);
    }

    function regionName(code) {
        try { return new Intl.DisplayNames([WishI18n.lang], { type: "region" }).of(code); } catch (e) { return code; }
    }

    // A row of choice chips (sort order or filter); the chosen one is highlighted.
    function chips(label, options, current, onPick) {
        var row = document.createElement("div");
        row.className = "stats-chips";
        row.setAttribute("role", "group");
        row.setAttribute("aria-label", label);
        options.forEach(function (o) {
            var b = document.createElement("button");
            b.type = "button";
            b.setAttribute("aria-pressed", o.value === current ? "true" : "false");
            if (o.flag) b.append(flagImg(o.flag));
            b.append(o.label);
            b.addEventListener("click", function () { onPick(o.value); drawStats(); });
            row.append(b);
        });
        return row;
    }

    function drawStats() {
        if (!stats) return;
        var list = $("statsList"), tools = $("statsTools");
        list.replaceChildren();
        tools.replaceChildren();
        document.querySelectorAll("#statsDialog [data-tab]").forEach(function (b) {
            b.setAttribute("aria-selected", b.getAttribute("data-tab") === statsTab ? "true" : "false");
        });

        if (statsTab === "countries") {
            // Every country, most wishes first.
            bars(list, Object.keys(stats.region).map(function (k) {
                return { flag: k, label: regionName(k), n: stats.region[k] };
            }).sort(function (a, b) { return b.n - a.n; }), t("statsUnit"));
            return;
        }

        if (statsTab === "topics") {
            tools.append(chips(t("statsSort"), [
                { value: "desc", label: t("statsMost") }, { value: "asc", label: t("statsLeast") }
            ], topicOrder, function (v) { topicOrder = v; }));
            // "Other" (no topic found) is not ranked: it would always win. It gets its own line below,
            // and the percentages are shares of the wishes whose topic is known.
            var keys = Object.keys(stats.topic).filter(function (k) { return k !== "other"; });
            var sum = keys.reduce(function (a, k) { return a + stats.topic[k]; }, 0) || 1;
            bars(list, keys.map(function (k) {
                return { icon: TOPIC_ICONS[k] || "\u2728", label: t("topic_" + k), n: stats.topic[k], text: Math.round(stats.topic[k] / sum * 100) + "%" };
            }).sort(function (a, b) { return topicOrder === "asc" ? a.n - b.n : b.n - a.n; }), "");
            if (stats.topic.other) {
                var note = document.createElement("li");
                note.className = "stats-other";
                note.textContent = t("statsOtherNote", { n: stats.topic.other.toLocaleString(WishI18n.lang) });
                list.append(note);
            }
            return;
        }

        // Liked wishes, most likes first, filtered by country and by topic.
        var mine = WishI18n.region ? WishI18n.region() : "";
        var top = stats.top.filter(allowed);
        var regions = {};
        top.forEach(function (w) { if (w.region) regions[w.region] = (regions[w.region] || 0) + 1; });
        var regionOpts = [{ value: "all", label: t("statsAll") }];
        if (mine) regionOpts.push({ value: mine, flag: mine, label: t("statsMyCountry") });
        Object.keys(regions).sort(function (a, b) { return regions[b] - regions[a]; }).forEach(function (r) {
            if (r !== mine) regionOpts.push({ value: r, flag: r, label: regionName(r) });
        });
        var topicOpts = [{ value: "all", label: t("statsAll") }].concat(Object.keys(TOPIC_ICONS).map(function (k) {
            return { value: k, label: TOPIC_ICONS[k] + " " + t("topic_" + k) };
        }));
        tools.append(
            chips(t("statsByCountry"), regionOpts, likedRegion, function (v) { likedRegion = v; }),
            chips(t("statsByTopic"), topicOpts, likedTopic, function (v) { likedTopic = v; })
        );
        var shown = top.filter(function (w) {
            if (likedRegion !== "all" && w.region !== likedRegion) return false;
            if (likedTopic !== "all" && (w.topics || "other").split(",").indexOf(likedTopic) < 0) return false;
            return true;
        }).sort(function (a, b) { return (b.likes || 0) - (a.likes || 0); });
        list.className = "stats-list stats-liked";
        if (!shown.length) { empty(list, top.length ? t("statsNoMatch") : t("statsNone")); return; }
        shown.slice(0, 20).forEach(function (w, i) {
            var li = document.createElement("li");
            var btn = document.createElement("button");
            btn.type = "button";
            var rank = document.createElement("b");
            rank.textContent = String(i + 1);
            var text = document.createElement("span");
            text.className = "stats-wish";
            if (w.region) text.append(flagImg(w.region));
            text.append(w.text);
            var heart = document.createElement("span");
            heart.className = "stats-heart";
            heart.textContent = "\u2665 " + (w.likes || 0).toLocaleString(WishI18n.lang);
            btn.append(rank, text, heart);
            btn.addEventListener("click", function () { $("statsDialog").close(); openReader(w, "fromTree"); });
            li.append(btn);
            list.append(li);
        });
    }

    function openStats() {
        track("tree_stats");
        var dlg = $("statsDialog");
        stats = null;
        $("statsTotal").textContent = t("statsLoading");
        $("statsList").replaceChildren();
        $("statsTools").replaceChildren();
        if (!dlg.open) dlg.showModal();
        api.stats().then(function (s) {
            stats = s;
            $("statsTotal").textContent = t("statsTotal", {
                n: (s.total || 0).toLocaleString(WishI18n.lang),
                c: Object.keys(s.region).length.toLocaleString(WishI18n.lang)
            });
            drawStats();
        }).catch(function () { $("statsTotal").textContent = t("errNetwork"); });
    }

    function openRandom() {
        track("wish_open_random");
        api.random().then(function (wish) {
            if (wish && allowed(wish)) {
                openReader(wish, "fromTree");
            } else if (wish) {
                // Landed on one the visitor reported; try once more.
                return api.random().then(function (w2) {
                    if (w2 && allowed(w2)) openReader(w2, "fromTree");
                    else toast(t("emptyTree"));
                });
            } else {
                toast(t("emptyTree"));
            }
        }).catch(function () { toast(t("errNetwork")); });
    }

    // ---------- the card heap: four cards fly out face down, then turn over ----------
    // Uses the wishes this page already has (no waiting for the server). Empty places get a
    // "hang the first wish" card; with adChance one place is a gold mystery card (never more than one).
    var SPREAD = { cards: 4, adChance: 1 };     // adChance 1 = one of the four is always the gold ad card
    var MINE_KEY = "ullim-my-wishes";           // wishes this visitor sent from this browser (newest first, max 20)

    function myWishes() {
        try { return (JSON.parse(localStorage.getItem(MINE_KEY) || "[]") || []).filter(function (w) { return w && w.id; }); }
        catch (e) { return []; }
    }
    function rememberMine(wish) {
        var list = myWishes().filter(function (w) { return w.id !== wish.id; });
        list.unshift(wish);
        try { localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(0, 20))); } catch (e) {}
    }
    // Add the wishes the server says this browser wrote (covers wishes from before it was remembered here).
    function mergeMine(list) {
        var have = myWishes(), ids = {};
        have.forEach(function (w) { ids[w.id] = true; });
        var all = have.concat((list || []).filter(function (w) { return !ids[w.id]; }));
        all.sort(function (a, b) { return (b.created || 0) - (a.created || 0); });
        try { localStorage.setItem(MINE_KEY, JSON.stringify(all.slice(0, 20))); } catch (e) {}
    }
    var known = [];          // wishes this page knows: the recent list + every new one that arrives

    function pickWishes(n) {
        var list = known.filter(allowed).slice();
        for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = list[i]; list[i] = list[j]; list[j] = x; }
        return list.slice(0, n);
    }

    function openHeap() {
        track("heap_spread");
        var heap = $("wishHeap"), hr = heap ? heap.getBoundingClientRect() : null;
        var from = hr ? { x: hr.left + hr.width / 2, y: hr.top + hr.height * 0.4 } : { x: innerWidth / 2, y: innerHeight };
        // If this visitor has written wishes, the first card is one of theirs (a random one if several).
        var mine = myWishes().filter(allowed);
        var first = mine.length ? mine[Math.floor(Math.random() * mine.length)] : null;
        var others = pickWishes(SPREAD.cards + 1).filter(function (w) { return !first || w.id !== first.id; });
        var items = (first ? [{ wish: first, mine: true }] : []).concat(others.map(function (w) { return { wish: w }; })).slice(0, SPREAD.cards);
        while (items.length < SPREAD.cards) items.push({ blank: true });
        var hasAds = window.UllimAds && UllimAds.ready && UllimAds.ready();
        if (hasAds && Math.random() < SPREAD.adChance) {
            // Prefer an empty place for the ad; otherwise replace a random card.
            var blanks = items.map(function (it, k) { return it.blank ? k : -1; }).filter(function (k) { return k >= 0; });
            var pool = items.map(function (it, k) { return it.mine ? -1 : k; }).filter(function (k) { return k >= 0; });
            var at = blanks.length ? blanks[Math.floor(Math.random() * blanks.length)] : pool[Math.floor(Math.random() * pool.length)];
            items[at] = { ad: true };
        }
        showSpread(items, from);
    }

    function cardFace(it) {
        var face = document.createElement("span");
        face.className = "hs-front";
        if (it.ad) {
            face.innerHTML = '<span class="wad-face"><span class="wad-star" aria-hidden="true">\u2726</span><span class="wad-title"></span><span class="wad-hint"></span></span>';
            face.querySelector(".wad-title").textContent = t("adCardTitle");
            face.querySelector(".wad-hint").textContent = t("adCardHint");
        } else if (it.blank) {
            face.innerHTML = '<span class="hs-blank"><span class="hs-blank-icon" aria-hidden="true">\u270E</span><span class="hs-blank-title"></span><span class="hs-blank-hint"></span></span>';
            face.querySelector(".hs-blank-title").textContent = t("spreadBlank");
            face.querySelector(".hs-blank-hint").textContent = t("spreadBlankHint");
        } else {
            face.append(WishCard.build(it.wish, "tag"));
            if (it.mine) {          // a round sticker on my own card
                var sticker = document.createElement("span");
                sticker.className = "hs-mine";
                sticker.innerHTML = '<span class="hs-mine-star" aria-hidden="true">★</span><span class="hs-mine-text"></span>';
                sticker.querySelector(".hs-mine-text").textContent = t("myWishBadge");
                face.append(sticker);
            }
        }
        return face;
    }

    function showSpread(items, from) {
        var box = document.createElement("div");
        box.className = "hspread";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", t("spreadTitle"));
        var title = document.createElement("p");
        title.className = "hspread-title";
        title.textContent = t("spreadTitle");
        var grid = document.createElement("div");
        grid.className = "hspread-grid";
        var bar = document.createElement("div");
        bar.className = "hspread-actions";
        var again = document.createElement("button");
        again.type = "button";
        again.className = "wbtn";
        again.textContent = t("spreadAgain");
        var close = document.createElement("button");
        close.type = "button";
        close.className = "wbtn is-primary";
        close.textContent = t("close");
        bar.append(again, close);
        box.append(title, grid, bar);
        document.body.append(box);

        items.forEach(function (it, i) {
            var b = document.createElement("button");
            b.type = "button";
            b.className = "hspread-card" + (it.ad ? " is-ad" : "") + (it.blank ? " is-blank" : "") + (it.mine ? " is-mine" : "");
            b.setAttribute("aria-label", it.ad ? t("adCardAria") : it.blank ? t("spreadBlank") :
                (it.mine ? t("myWishBadge") + ": " : "") + t("wishAria", { text: it.wish.text.slice(0, 60) }));
            var inner = document.createElement("span");
            inner.className = "hs-inner";
            var back = document.createElement("span");
            back.className = "hs-back";
            back.innerHTML = '<span aria-hidden="true">\u2726</span>';
            inner.append(back, cardFace(it));
            b.append(inner);
            b.style.setProperty("--i", String(i));
            b.style.setProperty("--rot", ((Math.random() - 0.5) * 8).toFixed(1) + "deg");
            grid.append(b);
            if (it.ad) track("adcard_shown");
            b.addEventListener("click", function () {
                var r = b.getBoundingClientRect();
                var at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                shut();
                if (it.ad) UllimAds.load().then(function (ads) { if (ads.length) revealAd(UllimAds.pick(ads, lastAd), at, "heap_spread"); });
                else if (it.blank) openCompose();
                else openReader(it.wish, "fromHeap");
            });
        });

        // Fly out of the heap (face down), then turn over one after another.
        Array.prototype.forEach.call(grid.children, function (c) {
            var r = c.getBoundingClientRect();
            c.style.setProperty("--fx", (from.x - (r.left + r.width / 2)).toFixed(0) + "px");
            c.style.setProperty("--fy", (from.y - (r.top + r.height / 2)).toFixed(0) + "px");
        });
        void box.offsetWidth;
        box.classList.add("is-on");
        var flipAt = WishScene.reduceMotion ? 0 : 520;
        Array.prototype.forEach.call(grid.children, function (c, i) {
            setTimeout(function () { c.classList.add("is-open"); }, flipAt + i * 130);
        });

        function shut() {
            box.classList.remove("is-on");
            document.removeEventListener("keydown", onKey);
            setTimeout(function () { box.remove(); }, 300);
        }
        function onKey(e) { if (e.key === "Escape") shut(); }
        close.addEventListener("click", shut);
        again.addEventListener("click", function () { shut(); setTimeout(openHeap, 200); });
        box.addEventListener("click", function (e) { if (e.target === box || e.target === grid) shut(); });
        document.addEventListener("keydown", onKey);
        setTimeout(function () { var first = grid.querySelector("button"); if (first) first.focus({ preventScroll: true }); }, 400);
    }

    function sendReport(event) {
        event.preventDefault();
        var reason = new FormData($("reportForm")).get("reason");
        if (!reading || !reason) return;
        var id = reading.id;
        reported.push(id);
        saveReported();
        WishScene.removeWish(id);
        api.report(id, reason).catch(function () {});
        track("wish_report", { reason: String(reason) });
        reader.close();
        toast(t("reported"));
    }

    // ---------- gift ----------
    var lastAd = "";
    function openGift(from) {
        if (window.UllimAds) {
            UllimAds.load().then(function (ads) {
                if (ads.length) revealAd(UllimAds.pick(ads, lastAd), from);
                else openBlessing();
            });
            track("gift_open");
            return;
        }
        openBlessing();
        track("gift_open");
    }

    // Card reveal: the card flies out of the gift spinning, then turns to its face (the ad).
    function revealAd(ad, from, slot) {
        lastAd = ad.id;
        var box = document.createElement("div");
        box.className = "greveal";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", ad.title);
        var rays = document.createElement("div");
        rays.className = "greveal-rays";
        var stage = document.createElement("div");
        stage.className = "greveal-stage";
        var cardEl = document.createElement("div");
        cardEl.className = "greveal-card";
        var back = document.createElement("div");
        back.className = "greveal-back";
        back.innerHTML = '<span class="greveal-star">✦</span>';
        var front = document.createElement("div");
        front.className = "greveal-front";
        front.append(UllimAds.card(ad, { lang: WishI18n.lang, placement: slot || "santa_gift", track: true, stats: true }));
        cardEl.append(back, front);
        stage.append(cardEl);
        var close = document.createElement("button");
        close.type = "button";
        close.className = "wbtn greveal-close";
        close.textContent = t("close");
        box.append(rays, stage, close);
        document.body.append(box);

        var cx = innerWidth / 2, cy = innerHeight / 2;
        if (from) {
            stage.style.setProperty("--fx", (from.x - cx).toFixed(0) + "px");
            stage.style.setProperty("--fy", (from.y - cy).toFixed(0) + "px");
        }
        requestAnimationFrame(function () { box.classList.add("is-on"); });
        setTimeout(function () {
            box.classList.add("is-shown");
            if (!WishScene.reduceMotion) WishScene.burst(cx, cy, 1.4);
            close.focus({ preventScroll: true });
        }, WishScene.reduceMotion ? 50 : 1500);

        function shut() {
            box.classList.remove("is-on");
            document.removeEventListener("keydown", onKey);
            setTimeout(function () { box.remove(); }, 350);
        }
        function onKey(e) { if (e.key === "Escape") shut(); }
        close.addEventListener("click", shut);
        box.addEventListener("click", function (e) { if (e.target === box || e.target === rays) shut(); });
        document.addEventListener("keydown", onKey);
    }

    function openBlessing() {
        var list = t("blessings");
        $("giftText").textContent = list[Math.floor(Math.random() * list.length)];
        $("giftDialog").showModal();
    }

    // ---------- language menu ----------
    // Themed language list (the system <select> list looks like Windows, not like the market).
    function buildLangMenu() {
        var btn = $("wishLangBtn"), list = $("wishLang");
        function close() { list.hidden = true; btn.setAttribute("aria-expanded", "false"); }
        function fill() {
            list.replaceChildren();
            WishI18n.languages.forEach(function (l) {
                var li = document.createElement("li");
                li.setAttribute("role", "option");
                li.tabIndex = 0;
                li.lang = l.code;
                li.textContent = l.name;
                li.setAttribute("aria-selected", l.code === WishI18n.lang ? "true" : "false");
                if (l.code === WishI18n.lang) $("wishLangName").textContent = l.name;
                var choose = function () { close(); if (l.code !== WishI18n.lang) WishI18n.set(l.code); };
                li.addEventListener("click", choose);
                li.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); } });
                list.append(li);
            });
        }
        fill();
        document.addEventListener("wish:lang", fill);
        btn.addEventListener("click", function (e) {
            e.stopPropagation();
            var open = list.hidden;
            list.hidden = !open;
            btn.setAttribute("aria-expanded", open ? "true" : "false");
            if (open) { var cur = list.querySelector('[aria-selected="true"]'); if (cur) cur.focus(); }
        });
        list.addEventListener("keydown", function (e) { if (e.key === "Escape") { close(); btn.focus(); } });
        document.addEventListener("click", function (e) { if (!list.hidden && !list.contains(e.target)) close(); });
    }

    // ---------- start ----------
    function bind() {
        $("writeBtn").addEventListener("click", openCompose);
        $("composeForm").addEventListener("submit", sendWish);
        $("composeCancel").addEventListener("click", function () { compose.close(); });
        $("wishText").addEventListener("input", function (e) {
            draft.text = e.target.value.slice(0, MAX_TEXT);
            refreshPreview();
        });
        $("wishName").addEventListener("input", function (e) {
            draft.name = e.target.value.slice(0, 16);
            refreshPreview();
        });
        PICKERS.forEach(function (p) {
            $(p.box).addEventListener("change", function (e) {
                draft[p.key] = Number(e.target.value);
                refreshPreview();
            });
        });

        $("readClose").addEventListener("click", function () { reader.close(); });
        $("likeBtn").addEventListener("click", toggleLike);
        $("shareWishBtn").addEventListener("click", shareWish);
        $("shareSiteBtn").addEventListener("click", shareSite);
        $("contactCopy").addEventListener("click", function () {
            var mail = "contact@ullimgames.com";
            var copy = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(mail) : Promise.reject();
            copy.then(function () { toast(t("mailCopied")); }).catch(function () { window.prompt(t("copyPrompt"), mail); });
            track("contact_copy");
        });
        // Gold snowflake: hide every control (calm view); the button itself stays to bring them back.
        $("calmBtn").addEventListener("click", function () {
            var on = !document.documentElement.classList.contains("is-calm");
            document.documentElement.classList.toggle("is-calm", on);
            $("calmBtn").setAttribute("aria-pressed", on ? "true" : "false");
            if (on) track("calm_view");
        });
        $("statsClose").addEventListener("click", function () { $("statsDialog").close(); });
        document.querySelectorAll("#statsDialog [data-tab]").forEach(function (b) {
            b.addEventListener("click", function () { statsTab = b.getAttribute("data-tab"); drawStats(); });
        });
        $("reportOpen").addEventListener("click", function () {
            $("readView").hidden = true;
            $("reportView").hidden = false;
            var first = $("reportForm").querySelector("input");
            if (first) first.focus();
        });
        $("reportBack").addEventListener("click", function () {
            $("readView").hidden = false;
            $("reportView").hidden = true;
        });
        $("reportForm").addEventListener("change", function () { $("reportSend").disabled = false; });
        $("reportForm").addEventListener("submit", sendReport);
        $("giftClose").addEventListener("click", function () { $("giftDialog").close(); });

        // Click on the dim area closes a dialog.
        document.querySelectorAll("dialog").forEach(function (d) {
            d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
        });

        document.addEventListener("wish:lang", function () {
            renderPresence();
            setSending(false);
            if (compose.open) refreshPreview();
        });
    }

    var total = 0;   // every wish kept on the server (shown on the card heap)

    function start() {
        WishI18n.apply();
        buildLangMenu();
        $("wishVersion").textContent = "v" + (window.WISH_VERSION || "");
        // Re-draw fallbacks as paintings once we know which ones exist.
        WishArt.ready(function () {
            preview = null;
            if (compose.open) { buildPickers(); refreshPreview(); }
        });
        bind();
        renderPresence();
        // A shared wish link opens that wish; otherwise the write-a-wish card opens on its own shortly after
        // arrival, so visitors can start right away.
        if (!openSharedWish()) {
            setTimeout(function () {
                if (!compose.open && !document.querySelector("dialog[open]")) openCompose();
            }, 1200);
        }

        WishScene.init({
            onOpenWish: function (wish) { openReader(wish, "fromSky"); },
            onTree: openStats,
            onRandom: openHeap,
            onAdCard: function (from) {
                if (!window.UllimAds) return;
                UllimAds.load().then(function (ads) { if (ads.length) revealAd(UllimAds.pick(ads, lastAd), from, "falling_card"); });
            },
            onGift: openGift
        });

        api.recent(RECENT).then(function (list) {
            total = list.total || list.length;
            known = list.slice();
            WishArt.ready(function () { WishScene.setPool(list.filter(allowed)); WishScene.setTotal(total); });
        }).catch(function () {});

        if (api.mine) api.mine().then(mergeMine);

        api.listen({
            onStatus: function (s) { status = s; renderPresence(); },
            onPresence: function (n) { online = n; renderPresence(); },
            onWish: function (wish) {
                if (!allowed(wish)) return;
                if (!known.some(function (k) { return k.id === wish.id; })) known.unshift(wish);
                total++;
                WishScene.setTotal(total);
                var wait = holdUntil - Date.now();
                if (wait > 0) setTimeout(function () { WishScene.addWish(wish); }, wait);
                else WishScene.addWish(wish);
            },
            onHide: function (id) {
                known = known.filter(function (k) { return k.id !== id; });
                total = Math.max(0, total - 1);
                WishScene.setTotal(total);
                WishScene.removeWish(id);
                if (reading && reading.id === id && reader.open) reader.close();
            }
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
})();
