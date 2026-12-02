/**
 * Google Analytics 4 for every public page of ullimgames.com.
 *
 * - Counts visits (daily / total visitors, where they came from, how long they stayed).
 * - No advertising features: ad storage and ad personalisation are always off.
 * - Visitors in the EU / UK / Switzerland are asked first (small banner). Until they agree,
 *   Google receives only cookieless pings (Consent Mode v2) and no analytics cookie is stored.
 *   Everyone else is counted normally; the privacy policy explains it (privacy.html, article 8).
 * - Not counted on localhost, so testing does not add fake visitors.
 *
 * Page code can send its own events:  window.ullimTrack("wish_sent", { region: "KR" })
 *
 * Our own counters (Firebase, shown on /admin/wishes.html right away; Google Analytics lags a day):
 *   visits/<day>/visitors          browsers that opened any page that day (once per browser per day)
 *   visits/<day>/pages/<page>      page opens
 *   events/<day>/<name>            play actions in COUNTED below
 *   ads/<ad id>/<day>/views|clicks ad cards shown / links pressed (view_promotion / select_promotion)
 * Days are Korean dates (Asia/Seoul). Not counted on localhost unless the address has ?count=1.
 */
(function () {
    "use strict";

    var ID = "G-1NGL3EZ6YW";
    var KEY = "ullim-consent";              // "granted" / "denied", remembered in this browser
    var LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = window.gtag || gtag;

    // Regions where we ask before counting (EEA + UK + Switzerland).
    var ASK = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IS", "IE", "IT", "LV", "LI",
        "LT", "LU", "MT", "NL", "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "GB", "CH"];
    var off = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };

    gtag("consent", "default", Object.assign({ analytics_storage: "denied", region: ASK, wait_for_update: 500 }, off));
    gtag("consent", "default", Object.assign({ analytics_storage: "granted" }, off));

    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    if (saved === "granted" || saved === "denied") gtag("consent", "update", { analytics_storage: saved });

    // ---------- our own counters (Firebase Realtime Database, plain HTTPS) ----------
    var DB = "https://ullimgames-ee784-default-rtdb.asia-southeast1.firebasedatabase.app";
    // The owner's own devices: open any page once with ?me=1 and this browser is never counted
    // (no Firebase counters, no Google Analytics). ?me=0 undoes it.
    var ME = false;
    try {
        if (/[?&]me=1\b/.test(location.search)) localStorage.setItem("ullim-me", "1");
        if (/[?&]me=0\b/.test(location.search)) localStorage.removeItem("ullim-me");
        ME = localStorage.getItem("ullim-me") === "1";
    } catch (e) {}
    var COUNT = !ME && (!LOCAL || /[?&]count=1\b/.test(location.search));
    var COUNTED = ["wish_sent", "wish_open_random", "wish_report", "gift_open", "santa_click", "gift_drop",
        "broom_sweep", "globe_click", "music_play", "snowglobe_shake", "tree_stats", "wish_like", "adcard_shown", "heap_spread", "calm_view", "wish_share", "site_share", "contact_copy"];

    function day() {
        try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()); }
        catch (e) { return new Date().toISOString().slice(0, 10); }
    }

    function bump(path) {
        if (!COUNT || !window.fetch) return;
        fetch(DB + "/" + path + ".json", {
            method: "PUT",
            body: JSON.stringify({ ".sv": { "increment": 1 } }),
            keepalive: true
        }).catch(function () {});
    }

    function pageKey() {
        var k = location.pathname.replace(/index\.html$/, "").replace(/\.html$/, "").replace(/^\/+|\/+$/g, "").replace(/\//g, "-");
        return (k || "home").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || "home";
    }

    (function countVisit() {
        if (/^\/admin\//.test(location.pathname)) return;
        var today = day();
        bump("visits/" + today + "/pages/" + pageKey());
        var seen = null;
        try { seen = localStorage.getItem("ullim-visit-day"); localStorage.setItem("ullim-visit-day", today); } catch (e) {}
        if (seen !== today) bump("visits/" + today + "/visitors");
    })();

    window.ullimTrack = function (name, params) {
        params = params || {};
        if (/^[a-z_]{1,40}$/.test(name) && COUNTED.indexOf(name) >= 0) bump("events/" + day() + "/" + name);
        var adId = /^[a-z0-9-]{1,40}$/i.test(params.promotion_id || "") ? params.promotion_id : "";
        if (adId && name === "view_promotion") {
            bump("ads/" + adId + "/" + day() + "/views");
            var seenKey = "ullim-ad-seen-" + adId, first = false;
            try { first = !localStorage.getItem(seenKey); if (first) localStorage.setItem(seenKey, "1"); } catch (e) {}
            if (first) bump("ads/" + adId + "/" + day() + "/people");   // each browser once per ad
        }
        if (adId && name === "select_promotion") bump("ads/" + adId + "/" + day() + "/clicks");
        if (LOCAL || ME) { if (window.console) console.debug("[analytics]", name, params); return; }
        gtag("event", name, params);
    };

    if (LOCAL || ME) return;

    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    document.head.appendChild(s);
    gtag("js", new Date());
    // Visits from app browsers (Instagram, KakaoTalk, ...) often arrive without any "came from" information,
    // so Google Analytics would file them under "direct". When the address has no utm_ tags, the app's own
    // browser name tells where the visitor came from; it is added to the address Google sees (the address
    // the visitor sees stays short, e.g. ullimgames.com/play/christmas-zone/).
    var APPS = [
        [/Instagram/i, "instagram"], [/FBAN|FBAV|FB_IAB/i, "facebook"], [/KAKAOTALK/i, "kakaotalk"],
        [/Barcelona|Threads/i, "threads"], [/musical_ly|TikTok|BytedanceWebview/i, "tiktok"],
        [/NAVER\(inapp|NAVER/i, "naver"], [/\bLine\//i, "line"], [/Twitter|TwitterAndroid/i, "x"],
        [/DaumApps/i, "daum"], [/everytimeApp/i, "everytime"]
    ];
    var config = { allow_google_signals: false, allow_ad_personalization_signals: false };
    if (!/[?&]utm_source=/.test(location.search)) {
        var ua = navigator.userAgent || "";
        for (var i = 0; i < APPS.length; i++) {
            if (APPS[i][0].test(ua)) {
                var sep = location.search ? "&" : "?";
                config.page_location = location.origin + location.pathname + location.search + sep +
                    "utm_source=" + APPS[i][1] + "&utm_medium=social&utm_campaign=inapp" + location.hash;
                break;
            }
        }
    }
    gtag("config", ID, config);

    // ---------- the consent banner (EU / UK / Swiss time zones only) ----------
    var tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (saved || !/^Europe\//.test(tz)) return;

    function banner() {
        var ko = /^ko/.test(document.documentElement.lang || "");
        var bar = document.createElement("div");
        bar.setAttribute("role", "dialog");
        bar.setAttribute("aria-label", ko ? "방문 통계 동의" : "Visit statistics consent");
        bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;" +
            "width:min(560px,calc(100% - 24px));box-sizing:border-box;padding:14px 16px;border-radius:14px;" +
            "background:rgba(14,20,40,.94);color:#f3efe6;font:14px/1.5 system-ui,sans-serif;" +
            "box-shadow:0 10px 30px rgba(0,0,0,.4);border:1px solid rgba(233,196,106,.35);" +
            "display:flex;flex-wrap:wrap;gap:10px;align-items:center;";
        var text = document.createElement("p");
        text.style.cssText = "margin:0;flex:1 1 260px;";
        text.textContent = ko
            ? "방문자 수를 세기 위해 Google 애널리틱스 쿠키를 써도 될까요? 광고에는 쓰지 않습니다."
            : "May we use Google Analytics cookies to count visits? They are never used for ads.";
        var more = document.createElement("a");
        more.href = "/privacy.html";
        more.textContent = ko ? " 자세히" : " Details";
        more.style.color = "#e9c46a";
        text.appendChild(more);
        function button(label, value, strong) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = label;
            b.style.cssText = "cursor:pointer;border-radius:999px;padding:7px 14px;font:600 13px system-ui,sans-serif;" +
                (strong ? "background:#e9c46a;color:#1b1407;border:0;" : "background:none;color:#f3efe6;border:1px solid rgba(243,239,230,.4);");
            b.addEventListener("click", function () {
                try { localStorage.setItem(KEY, value); } catch (e) {}
                gtag("consent", "update", { analytics_storage: value });
                bar.remove();
            });
            return b;
        }
        bar.append(text, button(ko ? "거절" : "Decline", "denied", false), button(ko ? "동의" : "Accept", "granted", true));
        document.body.appendChild(bar);
    }
    if (document.body) banner(); else document.addEventListener("DOMContentLoaded", banner);
})();
