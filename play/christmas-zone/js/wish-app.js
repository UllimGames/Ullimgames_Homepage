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
    function revealAd(ad, from) {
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
        front.append(UllimAds.card(ad, { lang: WishI18n.lang, placement: "santa_gift", track: true }));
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
        // The write-a-wish card opens on its own shortly after arrival, so visitors can start right away.
        setTimeout(function () {
            if (!compose.open && !document.querySelector("dialog[open]")) openCompose();
        }, 1200);

        WishScene.init({
            onOpenWish: function (wish) { openReader(wish, "fromSky"); },
            onTree: openRandom,
            onGift: openGift
        });

        api.recent(RECENT).then(function (list) {
            total = list.total || list.length;
            WishArt.ready(function () { WishScene.setPool(list.filter(allowed)); WishScene.setTotal(total); });
        }).catch(function () {});

        api.listen({
            onStatus: function (s) { status = s; renderPresence(); },
            onPresence: function (n) { online = n; renderPresence(); },
            onWish: function (wish) {
                if (!allowed(wish)) return;
                total++;
                WishScene.setTotal(total);
                var wait = holdUntil - Date.now();
                if (wait > 0) setTimeout(function () { WishScene.addWish(wish); }, wait);
                else WishScene.addWish(wish);
            },
            onHide: function (id) {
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
