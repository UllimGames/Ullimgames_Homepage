/**
 * Ad card template for any page of ullimgames.com.
 * The ads themselves live in /ads/ads.json (no code needed to add one). Preview: /ads/preview.html
 *
 *   UllimAds.load()                  → Promise<ad[]>   active ads only
 *   UllimAds.pick(ads, exceptId)     → one ad, chosen at random by weight
 *   UllimAds.card(ad, { lang, placement, track, stats })
 *                                    → <article> element. With track: true it counts a view when called
 *                                      and a click when the link is pressed (Firebase + Google Analytics).
 *                                      With stats: true a line shows how many people saw this ad so far.
 *
 * Needs /ads/ad-card.css on the page. Counting goes through window.ullimTrack (/js/analytics.js).
 */
(function () {
    "use strict";

    var URL = "/ads/ads.json";
    var cache = null, loadedCount = 0;

    function load() {
        if (!cache) {
            cache = fetch(URL, { cache: "no-cache" })
                .then(function (r) { return r.ok ? r.json() : { ads: [] }; })
                .catch(function () { return { ads: [] }; })
                .then(function (d) {
                    var list = (d.ads || []).filter(function (a) {
                        return a && a.active !== false && /^[a-z0-9-]{1,40}$/i.test(a.id || "") && a.title && a.image && a.link;
                    });
                    loadedCount = list.length;
                    return list;
                });
        }
        return cache;
    }

    function pick(ads, exceptId) {
        var pool = ads.filter(function (a) { return a.id !== exceptId; });
        if (!pool.length) pool = ads;
        var sum = pool.reduce(function (s, a) { return s + (a.weight > 0 ? a.weight : 1); }, 0), r = Math.random() * sum;
        for (var i = 0; i < pool.length; i++) {
            r -= pool[i].weight > 0 ? pool[i].weight : 1;
            if (r <= 0) return pool[i];
        }
        return pool[0] || null;
    }

    function field(ad, key, lang) {
        var en = lang && lang !== "ko" && ad.en && ad.en[key];
        return en || ad[key] || "";
    }

    function track(name, ad, placement) {
        if (!window.ullimTrack) return;
        window.ullimTrack(name, {
            promotion_id: ad.id,
            promotion_name: ad.title,
            creative_name: ad.company || "",
            creative_slot: placement || "page"
        });
    }

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text) n.textContent = text;
        return n;
    }

    function card(ad, opts) {
        opts = opts || {};
        var lang = opts.lang || (document.documentElement.lang || "ko").slice(0, 2);
        var root = el("article", "uad");
        root.setAttribute("data-ad", ad.id);

        var media = el("div", "uad-media");
        var img = el("img");
        img.src = ad.image;
        img.alt = "";
        img.decoding = "async";
        media.append(img);
        root.append(media, el("span", "uad-tag", "AD"));

        var body = el("div", "uad-body");
        if (field(ad, "company", lang)) body.append(el("p", "uad-company", field(ad, "company", lang)));
        body.append(el("h3", "uad-title", field(ad, "title", lang)));
        if (field(ad, "text", lang)) body.append(el("p", "uad-text", field(ad, "text", lang)));

        // ad.copy: the button copies this text (e.g. an e-mail address) instead of opening ad.link,
        // because a mailto: link only opens a mail app if the visitor has one set up.
        var link = ad.copy ? el("button", "uad-link") : el("a", "uad-link");
        if (ad.copy) {
            link.type = "button";
            link.addEventListener("click", function () { copyText(link, ad.copy, lang); });
        } else {
            link.href = ad.link;
            link.target = "_blank";
            link.rel = "noopener noreferrer sponsored";
        }
        if (ad.linkImage) {
            var icon = el("img", "uad-icon");
            icon.src = ad.linkImage;
            icon.alt = "";
            link.append(icon);
        }
        link.append(el("span", "uad-link-text", field(ad, "linkLabel", lang) || (lang === "ko" ? "자세히 보기" : "Learn more")));
        var arrow = el("span", "uad-arrow", "›");
        arrow.setAttribute("aria-hidden", "true");
        link.append(arrow);
        body.append(link);
        root.append(body);

        if (opts.track) {
            track("view_promotion", ad, opts.placement);
            link.addEventListener("click", function () { track("select_promotion", ad, opts.placement); });
        }
        if (opts.stats) {
            var line = el("p", "uad-stats");
            body.insertBefore(line, link);
            // Read a moment later so this view is already counted.
            setTimeout(function () { fillStats(line, ad.id, lang); }, opts.track ? 900 : 0);
        }
        return root;
    }

    // Copy text and say so on the button for two seconds.
    function copyText(btn, text, lang) {
        var label = btn.querySelector(".uad-link-text"), before = label ? label.textContent : "";
        function done(ok) {
            if (!label) return;
            label.textContent = ok ? (lang === "ko" ? "복사했어요! 메일로 문의해 주세요" : "Copied! Send us an e-mail") : text;
            setTimeout(function () { label.textContent = before; }, 2400);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
        else {
            var ta = document.createElement("textarea");
            ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
            document.body.append(ta); ta.select();
            var ok = false;
            try { ok = document.execCommand("copy"); } catch (e) {}
            ta.remove();
            done(ok);
        }
    }

    var DB = (window.ULLIM_FIREBASE && window.ULLIM_FIREBASE.databaseURL) ||
        "https://ullimgames-ee784-default-rtdb.asia-southeast1.firebasedatabase.app";

    // Sum of every day's counts for this ad (ads/<id>/<day>/{people, views}).
    function fillStats(line, id, lang) {
        fetch(DB.replace(/\/$/, "") + "/ads/" + encodeURIComponent(id) + ".json", { cache: "no-store" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (days) {
                var people = 0, views = 0;
                Object.keys(days || {}).forEach(function (d) {
                    people += (days[d] && days[d].people) || 0;
                    views += (days[d] && days[d].views) || 0;
                });
                if (!views) { line.remove(); return; }
                people = Math.max(1, people);
                var loc = lang === "ko" ? "ko-KR" : lang;
                line.textContent = lang === "ko"
                    ? "지금까지 " + people.toLocaleString(loc) + "명이 이 광고를 봤어요 (총 " + views.toLocaleString(loc) + "회)"
                    : people.toLocaleString(loc) + (people === 1 ? " person has" : " people have") + " seen this ad (" + views.toLocaleString(loc) + " views)";
            })
            .catch(function () { line.remove(); });
    }

    window.UllimAds = { load: load, pick: pick, card: card, ready: function () { return loadedCount > 0; } };
    load();     // fetch the list early so a card can be shown the moment it is needed
})();
