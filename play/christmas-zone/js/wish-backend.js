/**
 * Where wishes are stored and shared. The page only calls WishBackend.*, never the server directly,
 * so moving from the local test server to the live online service means adding one adapter here.
 *
 *   WishBackend.recent(limit)          → Promise<wish[]>  newest first; the array's .total = all wishes kept
 *   WishBackend.random()               → Promise<wish|null>
 *   WishBackend.send(card)             → Promise<wish>    rejects with Error(code) (empty, long, contact, language, spam, rate, network)
 *   WishBackend.report(id, reason)     → Promise
 *   WishBackend.listen(handlers)       handlers: onWish(wish), onHide(id), onPresence(n), onStatus("live" | "connecting" | "offline")
 *
 * wish = { id, text, name, style, sticker, region, lang, created }
 */
(function () {
    "use strict";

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

    // ---------- Local test server (tools/dev_server.py) ----------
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

    // ---------- Live service (to be added) ----------
    // When the Firebase project exists, add a `firebase` adapter with the same five functions
    // and pick it below when the page is not on localhost.

    window.WishBackend = local;
    window.WishBackend.clientId = clientId;
})();
