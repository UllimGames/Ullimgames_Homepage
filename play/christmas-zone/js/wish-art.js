/**
 * Picture list for the wish tree. Paintings live in /play/christmas-zone/art/ (made by tools/art/process_wish_art.py).
 * Until a painting exists, the page uses the fallback next to it, so nothing breaks while art is being made.
 *
 * WishArt.ready(callback)   runs once we know which paintings exist
 * WishArt.has(name)         true when art/<name>.webp loaded
 * WishArt.url(name)
 */
(function () {
    "use strict";

    var BASE = "/play/christmas-zone/art/";
    var version = "0"; // comes from art/manifest.json, so browsers fetch new paintings after each run of the script

    // Card pictures. The order must match the art sheet (art-0 … art-7).
    var ARTS = [
        { name: "Gingerbread house", fallback: "🏠" },
        { name: "Mulled wine", fallback: "☕" },
        { name: "Nutcracker", fallback: "💂" },
        { name: "Carousel", fallback: "🎠" },
        { name: "Lantern", fallback: "🏮" },
        { name: "Wreath", fallback: "🌲" },
        { name: "Snowman", fallback: "⛄" },
        { name: "Reindeer", fallback: "🦌" }
    ];
    // Card backgrounds (paper-0 … paper-5). `ink` = text color on top of it.
    var PAPERS = [
        { name: "Kraft", id: "kraft", ink: "dark" },
        { name: "Red velvet", id: "velvet", ink: "light" },
        { name: "Midnight", id: "midnight", ink: "light" },
        { name: "Tartan", id: "tartan", ink: "dark" },
        { name: "Holly", id: "holly", ink: "dark" },
        { name: "Wood", id: "wood", ink: "light" }
    ];
    // Wax seals (seal-0 … seal-5).
    var SEALS = [
        { name: "Red star", id: "red", symbol: "★" },
        { name: "Gold snowflake", id: "gold", symbol: "❄" },
        { name: "Green pine", id: "green", symbol: "▲" },
        { name: "Blue moon", id: "blue", symbol: "☾" },
        { name: "Burgundy heart", id: "wine", symbol: "♥" },
        { name: "Ivory holly", id: "ivory", symbol: "❦" }
    ];

    var SCENE = ["bg-wide", "bg-tall", "bg-wide-depth", "bg-tall-depth", "tree", "tree-giant", "broom", "sweeper", "sleigh", "globe", "gift", "gift-2"];

    var loaded = {};
    var waiting = [];
    var done = false;

    function url(name) { return BASE + name + ".webp?v=" + version; }

    function finish() {
        done = true;
        var root = document.documentElement;
        root.classList.add("art-known");     // until now the drawn placeholders stay hidden (no flash on reload)
        SCENE.forEach(function (n) { root.classList.toggle("has-" + n, !!loaded[n]); });
        if (loaded["bg-wide"] || loaded["bg-tall"]) {
            root.classList.add("has-bg");
            var bg = document.querySelector(".scene-bg");
            if (bg) {
                bg.style.setProperty("--bg-wide", loaded["bg-wide"] ? "url('" + url("bg-wide") + "')" : "none");
                bg.style.setProperty("--bg-tall", "url('" + url(loaded["bg-tall"] ? "bg-tall" : "bg-wide") + "')");
            }
        }
        waiting.forEach(function (fn) { fn(); });
        waiting = [];
    }

    // art/manifest.json is written by tools/art/process_wish_art.py. No file yet = no paintings, use fallbacks.
    fetch(BASE + "manifest.json", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : { files: [] }; })
        .catch(function () { return { files: [] }; })
        .then(function (m) {
            version = String(m.version || "0");
            (m.files || []).forEach(function (n) { loaded[n] = true; });
            if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", finish);
            else finish();
        });

    var TALL_BELOW = 0.75;   // width / height under which the tall (phone) painting is used
    function pickBg(w, h) {
        return loaded["bg-tall"] && h > 0 && w / h < TALL_BELOW ? "bg-tall" : "bg-wide";
    }

    window.WishArt = {
        pickBg: pickBg,
        ARTS: ARTS,
        PAPERS: PAPERS,
        SEALS: SEALS,
        url: url,
        has: function (name) { return !!loaded[name]; },
        ready: function (fn) { if (done) fn(); else waiting.push(fn); }
    };
})();
