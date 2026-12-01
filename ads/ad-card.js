/**
 * Ad card template for any page of ullimgames.com.
 * The ads themselves live in /ads/ads.json (no code needed to add one). Preview: /ads/preview.html
 *
 *   UllimAds.load()                  → Promise<ad[]>   active ads only
 *   UllimAds.pick(ads, exceptId)     → one ad, chosen at random by weight
 *   UllimAds.card(ad, { lang, placement, track })
 *                                    → <article> element. With track: true it counts a view when called
 *                                      and a click when the link is pressed (Firebase + Google Analytics).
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

        var link = el("a", "uad-link");
        link.href = ad.link;
        link.target = "_blank";
        link.rel = "noopener noreferrer sponsored";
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
        return root;
    }

    window.UllimAds = { load: load, pick: pick, card: card, ready: function () { return loadedCount > 0; } };
    load();     // fetch the list early so a card can be shown the moment it is needed
})();
