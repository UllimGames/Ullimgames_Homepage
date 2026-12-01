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

    window.ullimTrack = function (name, params) {
        if (LOCAL) { if (window.console) console.debug("[analytics]", name, params || {}); return; }
        gtag("event", name, params || {});
    };

    if (LOCAL) return;

    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    document.head.appendChild(s);
    gtag("js", new Date());
    gtag("config", ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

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
