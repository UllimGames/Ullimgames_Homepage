/**
 * Street life: wish cards lying on the painted ground, the card heap, the broom and the street sweeper.
 *
 * How it plays:
 *   1. A falling card lands on the square (nearer cards land lower on screen) and lies down flat.
 *   2. On the right of the square there is always a heap of cards. The number on it = every wish kept.
 *   3. Click the broom (leaning on the right-hand stall): it flies to the cards one by one, scrubs each with
 *      a puff of dust and sends it into the heap, then flies back to the wall.
 *   4. If cards are left lying around (TUNING.autoSweepAt or more), the old sweeper comes by himself
 *      (at most once per TUNING.sweeperCooldown) and sweeps the cards he passes into the heap.
 *   5. Click the heap to spread 4 random cards (one may be an ad, your own wish comes first).
 *
 * Everything stands on painted spots (picture coordinates), so it stays put on any screen size.
 * The sweeper sprite (art/sweeper.webp) is a strip of 4 poses:
 *   0, 1 = walking (almost the same), 2 = walking, other stride, 3 = turned toward the viewer.
 * A lot of dust around his feet and the broom hides the jumps between poses.
 *
 * WishStreet.init({ onOpenWish, onRandom })   after WishArt is ready
 * WishStreet.landing(z)               where a falling card of depth z should land, or null (no painted street)
 * WishStreet.lay(el, wish, x, land)   a card reached the ground: lie it down (x = its centre)
 * WishStreet.setTotal(n)              number shown on the heap
 * WishStreet.remove(id)               a wish was hidden (reports): take it off the ground and out of the heap
 * WishStreet.sweep()                  call the sweeper now
 */
(function () {
    "use strict";

    var TUNING = {
        // Painted spots: u = across (0..1), v = where it touches the ground (0 = top), h = height (share of painting height).
        // Broom: leaning on the wall of the right-hand stall. On narrow screens (the sides of the painting are
        // cropped) it keeps the same depth and size and just moves in from the right edge.
        broom: { "bg-wide": { u: 0.878, v: 0.752, h: 0.2 }, "bg-tall": { u: 0.86, v: 0.665, h: 0.08 } },
        broomEdge: 0.92,        // never further right than this share of the screen width
        broomMinPx: 90,         // never shorter than this (stays easy to click on small screens)
        // Heap: toward the middle of the square; moved right by its own width (shift = widths).
        heap:  { "bg-wide": { u: 0.68, v: 0.79 }, "bg-tall": { u: 0.64, v: 0.75 } },
        heapShift: 1,
        broomFlyMs: 200,        // quick hop from card to card
        broomScrubMs: 260,      // quick scrub on each card
        broomVisits: 8,         // cards the broom flies to one by one; the rest follow the last stroke
        ground: { "bg-wide": [0.77, 0.96], "bg-tall": [0.72, 0.9] },   // band of the square where cards land
        walk:  { "bg-wide": { v: 0.86, h: 0.16 }, "bg-tall": { v: 0.8, h: 0.09 } },
        heapBits: [34, 64],     // paper scraps that make the heap's shape (grows with the total, up to the 2nd number)
        heapSize: { "bg-wide": 2.4, "bg-tall": 1.62 },          // the heap is this much bigger than a card lying at the same spot
        heapKeep: 200,          // swept wishes remembered for clicks
        groundMax: 24,          // more than this: the oldest card on the ground fades away
        autoSweepAt: 10,        // this many cards on the ground → the sweeper comes
        sweeperCooldown: 90,    // seconds between two visits of the sweeper
        walkSeconds: 18,        // time to cross the whole street
        frameMs: 240,           // how long each walking pose shows
        pauseMs: 1800,          // the stop-and-look in the middle
        bounce: 2,              // px up and down per step
        dustEvery: 60           // ms between dust bursts (each burst = several puffs)
    };
    var WALK_FRAMES = [0, 1, 2, 1];
    var LOOK_FRAME = 3;
    var CARD_W = 124, CARD_H = 165;     // the small card size (wish.css .wcard--tag)

    var cb = {};
    var sky, broomBtn, man, sprite, dustBox, groundBox, heapEl, heapBitsEl, heapTopEl, heapCountEl;
    var W = 0, H = 0, running = null, lastDust = 0, lastVisit = -1e9;
    var lying = [];                     // { el, wish, x (centre), y (ground), s, gone }
    var swept = [];                     // wishes pulled into the heap
    var total = 0, bitsBuilt = 0;
    var heapPos = null, broomHome = null, broomBusy = false;
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

    function view() {
        var v = window.WishDepth && WishDepth.view();
        if (v) return v;
        if (!WishArt.has("bg-wide") && !WishArt.has("bg-tall")) return null;
        var pic = WishArt.pickBg(W, H);
        var aspect = pic === "bg-tall" ? 1536 / 2752 : 2752 / 1536, screen = W / H, sx = 1, sy = 1;
        if (screen > aspect) sy = aspect / screen; else sx = screen / aspect;
        return { sx: sx, sy: sy, ox: (1 - sx) / 2, oy: (1 - sy) * 0.8, pic: pic };
    }

    function toScreen(v, u, pv, h) {
        return { x: (u - v.ox) / v.sx * W, y: (pv - v.oy) / v.sy * H, h: (h || 0) / v.sy * H };
    }

    function pick(table, v) { return table[v.pic] || table["bg-wide"]; }

    // Card scale on the ground at screen height y: matches the depth the card fell at (far = small, high).
    function scaleAt(v, y) {
        var band = pick(TUNING.ground, v);
        var top = toScreen(v, 0, band[0]).y, bottom = toScreen(v, 0, band[1]).y;
        var k = Math.max(0, Math.min(1, (y - top) / Math.max(1, bottom - top)));
        return 0.5 + k * 0.55;
    }

    // ---------- placing things ----------
    var placeKey = "";
    function place() {
        var v = view();
        if (!v) return;
        var key = W + "," + H + "," + v.sx.toFixed(4) + "," + v.sy.toFixed(4);
        if (key === placeKey) return;
        placeKey = key;
        if (broomBtn) {
            var b = pick(TUNING.broom, v), p = toScreen(v, b.u, b.v, b.h);
            p.x = Math.min(p.x, W * TUNING.broomEdge);
            p.h = Math.max(p.h, TUNING.broomMinPx);
            broomHome = { x: p.x, y: p.y, s: scaleAt(v, p.y) };
            broomBtn.style.left = p.x.toFixed(1) + "px";
            broomBtn.style.top = (p.y - p.h).toFixed(1) + "px";
            broomBtn.style.height = p.h.toFixed(1) + "px";
        }
        if (heapEl) {
            var spot = pick(TUNING.heap, v), q = toScreen(v, spot.u, spot.v);
            heapPos = { x: q.x, y: q.y, s: scaleAt(v, q.y) * pick(TUNING.heapSize, v) };
            q.x = Math.min(q.x + 200 * heapPos.s * TUNING.heapShift, W - 110 * heapPos.s);   // 200 = heap width in CSS
            if (broomHome) q.x = Math.min(q.x, broomHome.x - 100 * heapPos.s - 24);           // never covers the broom
            heapPos.x = q.x;
            heapEl.style.left = q.x.toFixed(1) + "px";
            heapEl.style.top = q.y.toFixed(1) + "px";
            heapEl.style.setProperty("--s", heapPos.s.toFixed(3));
            heapEl.hidden = false;
        }
        // The screen changed size (rotation, phone address bar, window resize): put the lying cards back on the ground.
        lying.forEach(function (c) {
            if (c.gone || c.pv == null || c.u == null) return;
            var p = toScreen(v, c.u, c.pv);
            c.x = p.x; c.y = p.y; c.s = scaleAt(v, p.y);
            c.el.style.zIndex = String(Math.round(c.y));
            c.el.style.transform = lyingTransform(c);
        });
    }

    function heapTop() {
        var p = heapPos || { x: W * 0.8, y: H * 0.85, s: 1 };
        return { x: p.x, y: p.y - 58 * p.s };
    }

    // ---------- the heap ----------
    // A mound of paper scraps in the card papers' colours, then the last swept card lying on top.
    function paperUrl(i) { return WishArt.has("paper-" + i) ? WishArt.url("paper-" + i) : ""; }
    var FALLBACK_PAPER = ["#c39b6c", "#7a1422", "#17234a", "#1f4d3a", "#f3ead8", "#4a2f22"];

    function addBits(count) {
        for (var n = 0; n < count; n++) {
            var i = bitsBuilt++;
            // Mound: pieces near the middle can sit higher; later pieces go on top (they are drawn over).
            var x = (Math.random() * 2 - 1);
            var spread = 1 - x * x;                                     // 1 in the middle, 0 at the edges
            var y = Math.sqrt(Math.random()) * spread * (0.45 + Math.min(1, i / 40) * 0.55);
            var bit = document.createElement("span");
            bit.className = "wheap-bit";
            var paper = Math.floor(Math.random() * 6), url = paperUrl(paper);
            bit.style.background = url ? "center / cover url('" + url + "')" : FALLBACK_PAPER[paper];
            bit.style.setProperty("--x", (x * 58).toFixed(1));
            bit.style.setProperty("--y", (y * 58).toFixed(1));
            bit.style.setProperty("--r", ((Math.random() - 0.5) * 120).toFixed(1) + "deg");
            bit.style.setProperty("--t", (58 + Math.random() * 18).toFixed(1) + "deg");
            bit.style.zIndex = String(Math.round(y * 100) + 10);
            if (Math.random() < 0.6) {
                var seal = document.createElement("i");
                seal.style.background = ["#a3192a", "#c4932f", "#2a6a4c", "#26407a", "#6e1631", "#e8dcc4"][Math.floor(Math.random() * 6)];
                bit.append(seal);
            }
            heapBitsEl.append(bit);
        }
    }

    function growHeap() {
        var want = Math.min(TUNING.heapBits[1], TUNING.heapBits[0] + Math.round(Math.log(1 + total) * 3));
        if (want > bitsBuilt) addBits(want - bitsBuilt);
    }

    function setTotal(n) {
        total = Math.max(0, n | 0);
        if (heapCountEl) heapCountEl.textContent = total.toLocaleString(WishI18n.lang);
        if (heapBitsEl) growHeap();
    }

    function putOnTop(wish) {
        swept.push(wish);
        if (swept.length > TUNING.heapKeep) swept.shift();
        var card = document.createElement("span");
        card.className = "wheap-top";
        card.dataset.id = wish.id;
        card.style.setProperty("--r", ((Math.random() - 0.5) * 60).toFixed(1) + "deg");
        card.append(WishCard.build(wish, "tag"));
        heapTopEl.append(card);
        while (heapTopEl.children.length > 3) heapTopEl.firstElementChild.remove();
        Array.prototype.forEach.call(heapTopEl.children, function (c, k, all) { c.style.setProperty("--k", String(all.length - 1 - k)); });
        addBits(1);
        heapEl.classList.remove("is-bump");
        void heapEl.offsetWidth;
        heapEl.classList.add("is-bump");
    }

    // ---------- cards on the ground ----------
    function landing(z) {
        var v = view();
        if (!v || !groundBox || !W || !H) return null;
        var band = pick(TUNING.ground, v);
        var k = Math.max(0, Math.min(1, (z - 0.72) / 0.36));               // depth range of falling cards
        var pv = band[0] + (band[1] - band[0]) * (k * 0.85 + Math.random() * 0.15);
        var y = toScreen(v, 0, pv).y;
        return { y: y, s: scaleAt(v, y), pv: pv };
    }

    function lyingTransform(c) {
        return "translate3d(" + (c.x - CARD_W / 2).toFixed(1) + "px," + (c.y - CARD_H).toFixed(1) + "px,0) scale(" +
            c.s.toFixed(3) + ") perspective(520px) rotateX(" + c.tilt.toFixed(1) + "deg) rotateZ(" + c.turn.toFixed(1) + "deg)";
    }

    function lay(el, wish, x, land) {
        var v = view();
        var c = { el: el, wish: wish, x: x, y: land.y, s: land.s,
            tilt: 66 + Math.random() * 6, turn: (Math.random() - 0.5) * 50, gone: false,
            // Spot on the painting (not on the screen), so the card stays on the ground when the screen size changes.
            pv: land.pv, u: v ? v.ox + x / W * v.sx : null };
        el.classList.remove("is-fresh", "is-far");
        el.classList.add("is-lying");
        groundBox.append(el);
        el.style.zIndex = String(Math.round(c.y));
        el.style.transform = lyingTransform(c);
        lying.push(c);
        if (!reduce) puff(c.x, c.y - 4, 26 * c.s);
        while (lying.filter(function (n) { return !n.gone; }).length > TUNING.groundMax) {
            var old = lying.find(function (n) { return !n.gone; });
            old.gone = true;
            old.el.classList.add("is-fading");
            dropLater(old, 900);
        }
    }

    function dropLater(c, ms) {
        setTimeout(function () {
            c.el.remove();
            var i = lying.indexOf(c);
            if (i >= 0) lying.splice(i, 1);
        }, ms);
    }

    // One card is pulled into the heap: it lifts a little, shrinks and flies onto the top of the mound.
    function pullCard(c, delay) {
        if (c.gone) return;
        c.gone = true;
        c.el.style.pointerEvents = "none";   // a card on its way to the heap can no longer be clicked
        setTimeout(function () {
            var target = heapTop();
            if (!reduce) puff(c.x, c.y - 4, 30 * c.s);
            c.x = target.x + (Math.random() - 0.5) * 20; c.y = target.y; c.s *= 0.6; c.turn += (Math.random() - 0.5) * 120;
            c.el.classList.add("is-pulled");
            c.el.style.zIndex = "999";
            c.el.style.transform = lyingTransform(c);
            setTimeout(function () {
                putOnTop(c.wish);
                if (!reduce) puff(target.x, target.y, 30);
            }, 620);
            dropLater(c, 700);
        }, delay || 0);
    }

    // The broom flies off the wall to each card, scrubs it (strokes + dust) and flicks it into the heap.
    function broomTo(x, y, scale) {
        broomBtn.style.setProperty("--bx", (x - broomHome.x).toFixed(1) + "px");
        broomBtn.style.setProperty("--by", (y - broomHome.y).toFixed(1) + "px");
        broomBtn.style.setProperty("--bs", scale.toFixed(3));
    }

    function scrub(c, done) {
        broomBtn.classList.remove("is-scrub");
        void broomBtn.offsetWidth;
        broomBtn.classList.add("is-scrub");
        var n = 0, steps = 4;
        var dust = setInterval(function () {
            if (!reduce) puff(c.x + (Math.random() - 0.5) * 50 * c.s, c.y - 6 * c.s, (26 + Math.random() * 18) * c.s, true);
            if (++n >= steps) { clearInterval(dust); done(); }
        }, TUNING.broomScrubMs / steps);
    }

    function broomSweep() {
        if (window.ullimTrack) ullimTrack("broom_sweep", { cards: lying.filter(function (c) { return !c.gone; }).length });
        if (broomBusy || !broomHome) return;
        var left = lying.filter(function (c) { return !c.gone; });
        if (!left.length) {   // nothing to sweep: a little shake on the wall
            broomBtn.classList.remove("is-scrub");
            void broomBtn.offsetWidth;
            broomBtn.classList.add("is-scrub");
            return;
        }
        broomBusy = true;
        broomBtn.classList.add("is-flying");
        void broomBtn.offsetWidth;          // let the flying transition take hold before the first move
        // Visit the nearest card first, then always the next nearest.
        var order = [], here = { x: broomHome.x, y: broomHome.y };
        while (left.length) {
            left.sort(function (a, b) { return Math.hypot(a.x - here.x, a.y - here.y) - Math.hypot(b.x - here.x, b.y - here.y); });
            here = left.shift();
            order.push(here);
        }
        var visits = order.slice(0, TUNING.broomVisits), rest = order.slice(TUNING.broomVisits);
        var k = 0;
        (function next() {
            if (k >= visits.length) {
                rest.forEach(function (c, n) { pullCard(c, n * 90); });
                broomTo(broomHome.x, broomHome.y, 1);
                setTimeout(function () { broomBtn.classList.remove("is-flying"); broomBusy = false; }, TUNING.broomFlyMs + 150);
                return;
            }
            var c = visits[k++];
            if (c.gone) { next(); return; }
            broomTo(c.x + 14 * c.s, c.y + 4 * c.s, Math.max(0.55, c.s / (broomHome.s || 1)));
            setTimeout(function () {
                scrub(c, function () { pullCard(c, 0); next(); });
            }, TUNING.broomFlyMs);
        })();
    }

    function remove(id) {
        lying.forEach(function (c) {
            if (c.wish.id === id && !c.gone) { c.gone = true; c.el.classList.add("is-fading"); dropLater(c, 900); }
        });
        swept = swept.filter(function (w) { return w.id !== id; });
        if (heapTopEl) heapTopEl.querySelectorAll(".wheap-top").forEach(function (n) { if (n.dataset.id === id) n.remove(); });
    }

    // ---------- dust ----------
    function puff(x, y, size, heavy) {
        var d = document.createElement("span");
        d.className = "wdust" + (heavy ? " is-heavy" : "");
        d.style.left = x.toFixed(1) + "px";
        d.style.top = y.toFixed(1) + "px";
        d.style.setProperty("--s", size.toFixed(1) + "px");
        d.style.setProperty("--dx", ((Math.random() - 0.5) * size * 0.9).toFixed(1) + "px");
        dustBox.append(d);
        setTimeout(function () { d.remove(); }, 1600);
    }

    // ---------- the sweeper ----------
    function step(t) {
        if (!running) return;
        var r = running;
        var v = view();
        if (!v) { running = null; man.hidden = true; return; }
        var lane = pick(TUNING.walk, v);
        var walked = t - r.start - (r.pauseAt ? Math.min(TUNING.pauseMs, t - r.pauseAt) : 0);
        if (!r.pauseAt && walked >= r.duration / 2) r.pauseAt = t;
        var paused = r.pauseAt && t - r.pauseAt < TUNING.pauseMs;
        var p = Math.min(1, walked / r.duration);
        var u = r.dir > 0 ? -0.08 + p * 1.16 : 1.08 - p * 1.16;
        var pos = toScreen(v, u, lane.v, lane.h);
        var h = pos.h, w = h * (378 / 364);
        var frame = paused ? LOOK_FRAME : WALK_FRAMES[Math.floor((t - r.start) / TUNING.frameMs) % WALK_FRAMES.length];
        var bob = paused ? 0 : Math.abs(Math.sin((t - r.start) / TUNING.frameMs * Math.PI / 2)) * -TUNING.bounce;

        man.style.width = w.toFixed(1) + "px";
        man.style.height = h.toFixed(1) + "px";
        man.style.transform = "translate3d(" + (pos.x - w / 2).toFixed(1) + "px," + (pos.y - h + bob).toFixed(1) + "px,0)";
        sprite.style.transform = r.dir > 0 ? "" : "scaleX(-1)";
        sprite.style.backgroundPosition = (frame * 100 / 3).toFixed(3) + "% 0";

        // Plenty of dust: at the broom and all around the feet, so the step between poses is hard to see.
        if (!paused && t - lastDust > TUNING.dustEvery) {
            lastDust = t;
            var bx = pos.x + (r.dir > 0 ? -0.34 : 0.34) * w;
            puff(bx + (Math.random() - 0.5) * w * 0.2, pos.y - h * 0.05, h * (0.28 + Math.random() * 0.18), true);
            puff(pos.x + (Math.random() - 0.5) * w * 0.45, pos.y - h * 0.04, h * (0.3 + Math.random() * 0.2), true);
            if (Math.random() < 0.6) puff(pos.x + (Math.random() - 0.5) * w * 0.7, pos.y - h * 0.1, h * (0.22 + Math.random() * 0.15), true);
        }
        // Cards he walks past are swept into the heap.
        lying.forEach(function (c) {
            if (!c.gone && Math.abs(pos.x - c.x) < w * 0.3) pullCard(c, 0);
        });

        if (p >= 1) { running = null; man.hidden = true; return; }
        requestAnimationFrame(step);
    }

    function sweep() {
        if (running || !man || !WishArt.has("sweeper") || reduce) return;
        lastVisit = performance.now();
        running = { start: performance.now(), dir: Math.random() < 0.5 ? 1 : -1, duration: TUNING.walkSeconds * 1000, pauseAt: 0 };
        man.hidden = false;
        requestAnimationFrame(step);
    }

    function measure() {
        W = sky.clientWidth;
        H = sky.clientHeight;
        placeKey = "";
    }

    function frame(t) {
        place();
        var onGround = 0;
        for (var i = 0; i < lying.length; i++) if (!lying[i].gone) onGround++;
        if (onGround >= TUNING.autoSweepAt && !running && t - lastVisit > TUNING.sweeperCooldown * 1000) sweep();
        requestAnimationFrame(frame);
    }

    function init(handlers) {
        cb = handlers || {};
        sky = document.getElementById("wishSky");
        broomBtn = document.getElementById("wishBroom");
        man = document.getElementById("wishSweeper");
        dustBox = document.getElementById("wishDust");
        groundBox = document.getElementById("wishGroundCards");
        heapEl = document.getElementById("wishHeap");
        if (!sky || !man || !groundBox) return;
        if (heapEl) {
            heapBitsEl = heapEl.querySelector(".wheap-bits");
            heapTopEl = heapEl.querySelector(".wheap-tops");
            heapCountEl = heapEl.querySelector(".wheap-count");
            // The heap, the broom and the cards on the ground slide with the painted ground (mouse 2.5D).
            if (window.WishDepth) { WishDepth.pin(heapEl); WishDepth.pin(groundBox); }
            heapEl.addEventListener("click", function () {
                // Always the 4-card spread. (It used to open one swept card once anything had been swept,
                // so after the first sweep the heap showed single cards instead of the spread.)
                if (cb.onRandom) cb.onRandom();
            });
            growHeap();
        }
        sprite = man.querySelector(".wish-sweeper-sprite");
        if (WishArt.has("sweeper")) sprite.style.backgroundImage = "url('" + WishArt.url("sweeper") + "')";
        if (broomBtn && WishArt.has("broom")) {
            broomBtn.querySelector("img").src = WishArt.url("broom");
            broomBtn.hidden = false;
            broomBtn.addEventListener("click", broomSweep);
            if (window.WishDepth) WishDepth.pin(broomBtn);
        }
        measure();
        window.addEventListener("resize", measure);
        requestAnimationFrame(frame);
    }

    window.WishStreet = { init: init, landing: landing, lay: lay, setTotal: setTotal, remove: remove, sweep: sweep };
})();
