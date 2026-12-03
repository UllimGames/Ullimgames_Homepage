/**
 * Visual effects only: the evening market scene, snow, string lights, bokeh, falling wish cards,
 * Santa's sleigh, gifts, tree and snow globe. Rules and server calls live in wish-app.js.
 * Numbers worth tuning are in TUNING.
 *
 * WishScene.init({ onOpenWish(wish), onTree(), onRandom(), onGift(from), onAdCard(from) })   onTree: stats board, onRandom: the card heap
 * WishScene.setPool(wishes) / addWish(wish) / removeWish(id)
 * WishScene.blizzard(ms)            heavy snow for a while
 * WishScene.starPoint()             {x, y} of the tree star on screen
 * WishScene.celebrate()             star flash + light burst (a wish arrived)
 * WishScene.sparkle(x, y, n)
 * WishScene.orb(from, to, done)     glowing light that flies from one point to another
 */
(function () {
    "use strict";

    var TUNING = {
        tagsWide: 9, tagsNarrow: 5,     // falling cards on screen at once
        tagEvery: 2300,                 // ms between new cards
        tagSpeed: [18, 30],             // px per second at normal depth
        depth: [0.72, 1.08],            // far cards are smaller, softer and slower
        snowFar: 140, snowNear: 26, blizzard: 950, blizzardNear: 140,
        adCardEvery: 8,                 // one gold mystery card (an ad inside) per this many falling wish cards
        santaSayAt: 0.22, santaSayMs: 5200,   // Santa's greeting: when in the flight (0..1) and for how long
        bokeh: 16,                      // soft warm light circles floating in front
        strands: [                      // string lights across the top: y at both ends and sag, as share of height
            { y0: 0.05, y1: 0.12, sag: 0.08, bulbs: 22 },
            { y0: 0.16, y1: 0.09, sag: 0.07, bulbs: 18 }
        ],
        parallax: 14,                   // px the scene shifts with the pointer
        santaFirst: 2500, santaEvery: [16000, 26000], santaFlight: 15000,
        giftLifetime: 25000,
        santaClicksPerGift: 3,   // clicks on Santa before he drops a gift
        giftsPerFlight: 1        // gifts per trip across the sky
    };

    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var cb = {};
    var el = {};
    var W = 0, H = 0, groundY = 0, dpr = 1;
    var backCtx, frontCtx;
    var pointer = { x: 0, y: 0, tx: 0, ty: 0, sx: 0, sy: 0 };
    // Filming (?film=1, used by film.html): the mouse does not move the scene; a slow, small automatic
    // sway keeps the 2.5D depth visible without making viewers dizzy.
    var FILM = /[?&]film=1\b/.test(location.search);
    var FILM_SWAY = { x: 0.22, y: 0.07, px: 26, py: 38 };   // strength left/right, up/down; seconds per swing

    // ---------- glow sprites (drawn once, stamped many times) ----------
    function sprite(size, stops) {
        var c = document.createElement("canvas");
        c.width = c.height = size;
        var g = c.getContext("2d");
        var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        stops.forEach(function (s) { grad.addColorStop(s[0], s[1]); });
        g.fillStyle = grad;
        g.fillRect(0, 0, size, size);
        return c;
    }
    var BULB = sprite(64, [[0, "rgba(255,246,214,1)"], [0.12, "rgba(255,214,128,.95)"], [0.35, "rgba(255,170,70,.35)"], [1, "rgba(255,140,40,0)"]]);
    var BOKEH = sprite(128, [[0, "rgba(255,206,130,.55)"], [0.6, "rgba(255,180,90,.25)"], [1, "rgba(255,160,70,0)"]]);
    var FLAKE = sprite(32, [[0, "rgba(255,255,255,1)"], [0.4, "rgba(255,255,255,.7)"], [1, "rgba(255,255,255,0)"]]);

    // ---------- snow ----------
    var far = [], near = [], blizzardUntil = 0, stormDir = 1, stormSeed = 0;

    // Wind in px/s: calm = a light breeze; storm = gusts from a random side that swing back and forth.
    function windAt(t) {
        return 9 * Math.sin(t / 11000);   // a soft, slow breeze; the snow globe only adds flakes, never gusts
    }

    function flake(layer, top) {
        var nearLayer = layer === "near";
        return {
            x: Math.random() * W,
            y: top ? -20 : Math.random() * H,
            r: nearLayer ? 3 + Math.random() * 4 : 0.7 + Math.random() * 1.9,
            vy: nearLayer ? 50 + Math.random() * 40 : 16 + Math.random() * 30,
            sway: Math.random() * 6.28,
            swaySpeed: 0.3 + Math.random() * 1.1,
            alpha: nearLayer ? 0.35 + Math.random() * 0.3 : 0.45 + Math.random() * 0.5
        };
    }

    function stepSnow(list, want, layer, ctx, dt, t) {
        while (list.length < want) list.push(flake(layer, list.length > 0));
        var storm = t < blizzardUntil;
        var wind = windAt(t);
        for (var i = list.length - 1; i >= 0; i--) {
            var f = list[i];
            f.sway += f.swaySpeed * dt;
            f.y += f.vy * dt * (storm ? 1.15 : 1);
            f.x += (Math.sin(f.sway) * 14 + wind * (0.7 + f.r * 0.08)) * dt;
            var gone = f.y > H + 20 || (wind >= 0 && f.x > W + 40) || (wind < 0 && f.x < -40) || f.x < -W || f.x > W * 2;
            if (gone) {
                if (list.length > want) { list.splice(i, 1); continue; }
                // Come back in from upwind: along the windward edge, or from the top shifted against the wind,
                // so every corner of the screen gets snow.
                if (Math.abs(wind) > 20 && Math.random() < 0.45) {
                    f.x = wind > 0 ? -30 : W + 30;
                    f.y = Math.random() * H;
                } else {
                    var drift = wind * (H / Math.max(20, f.vy * (storm ? 1.8 : 1)));
                    f.y = -20;
                    f.x = Math.random() * (W + Math.abs(drift)) - (drift > 0 ? drift : 0);
                }
            }
            var s = f.r * 2.4;
            ctx.globalAlpha = f.alpha;
            ctx.drawImage(FLAKE, f.x - s / 2, f.y - s / 2, s, s);
        }
        ctx.globalAlpha = 1;
    }

    // ---------- string lights and bokeh ----------
    var bokeh = [];

    function makeBokeh() {
        return {
            x: Math.random() * W,
            y: H * (0.35 + Math.random() * 0.65),
            r: 18 + Math.random() * 52,
            vx: (Math.random() - 0.5) * 6,
            vy: -2 - Math.random() * 5,
            a: 0.05 + Math.random() * 0.12,
            p: Math.random() * 6.28
        };
    }

    function drawLights(ctx, t) {
        var sec = t / 1000;
        var shiftX = pointer.x * TUNING.parallax * 1.4;
        TUNING.strands.forEach(function (s, si) {
            if (W < 700 && si > 0) return;
            var y0 = H * s.y0, y1 = H * s.y1;
            var sag = H * s.sag + Math.sin(sec * 0.7 + si) * 3;
            var x0 = -40 + shiftX, x1 = W + 40 + shiftX;
            function pt(u) {
                return { x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u + sag * 4 * u * (1 - u) };
            }
            ctx.strokeStyle = "rgba(20,14,10,.75)";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            for (var k = 0; k <= 40; k++) {
                var p = pt(k / 40);
                if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
            }
            ctx.stroke();
            var count = W < 700 ? Math.round(s.bulbs * 0.6) : s.bulbs;
            ctx.globalCompositeOperation = "lighter";
            for (var b = 1; b < count; b++) {
                var q = pt(b / count);
                var tw = reduce ? 1 : 0.75 + 0.25 * Math.sin(sec * (1.3 + (b % 5) * 0.3) + b * 1.7 + si);
                var size = 30 * tw + 6;
                ctx.globalAlpha = 0.9;
                ctx.drawImage(BULB, q.x - size / 2, q.y + 6 - size / 2, size, size);
            }
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = "source-over";
        });
    }

    function drawBokeh(ctx, dt, t) {
        while (bokeh.length < (reduce ? 6 : TUNING.bokeh)) bokeh.push(makeBokeh());
        ctx.globalCompositeOperation = "lighter";
        bokeh.forEach(function (b) {
            b.x += b.vx * dt; b.y += b.vy * dt;
            if (b.y < H * 0.25 || b.x < -80 || b.x > W + 80) { Object.assign(b, makeBokeh(), { y: H + 40 }); }
            var pulse = 0.7 + 0.3 * Math.sin(t / 1400 + b.p);
            var size = b.r * 2;
            ctx.globalAlpha = b.a * pulse;
            ctx.drawImage(BOKEH, b.x - pointer.x * 22 - size / 2, b.y - pointer.y * 10 - size / 2, size, size);
        });
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
    }

    // ---------- falling wish cards ----------
    var pool = [], poolIndex = 0, urgent = [], falling = [], lastSpawn = 0, spawnCount = 0;

    // A gold-trimmed card whose front is hidden; opening it shows an ad (wish-app.js revealAd).
    function spawnAdTag() {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "wtag wtag--ad";
        btn.setAttribute("aria-label", WishI18n.t("adCardAria"));
        btn.innerHTML = '<span class="wad-face"><span class="wad-star" aria-hidden="true">✦</span>' +
            '<span class="wad-title"></span><span class="wad-hint"></span></span>';
        btn.querySelector(".wad-title").textContent = WishI18n.t("adCardTitle");
        btn.querySelector(".wad-hint").textContent = WishI18n.t("adCardHint");
        el.tags.append(btn);
        var z = 0.95 + Math.random() * 0.12, width = btn.offsetWidth || 130;
        var item = {
            wish: { id: "ad-" + Date.now() }, el: btn, z: z, ad: true,
            x: 10 + Math.random() * Math.max(10, W - width * z - 20),
            y: -btn.offsetHeight - 30, h: (btn.offsetHeight || 170) * z,
            speed: TUNING.tagSpeed[0] * z, phase: Math.random() * 6.28, sway: 10 + Math.random() * 12,
            tilt: reduce ? 0 : 4, spin: Math.random() * 6.28, paused: false, gone: false,
            land: null                       // never lies down: it falls off the bottom if nobody opens it
        };
        btn.style.zIndex = "200";
        btn.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") item.paused = true; });
        btn.addEventListener("pointerleave", function () { item.paused = false; });
        btn.addEventListener("click", function () {
            var r = btn.getBoundingClientRect();
            burst(r.left + r.width / 2, r.top + r.height / 2, 0.8);
            falling.splice(falling.indexOf(item), 1);
            btn.remove();
            cb.onAdCard && cb.onAdCard({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        });
        falling.push(item);
        if (window.ullimTrack) ullimTrack("adcard_shown");
    }

    function maxTags() { return W < 700 ? TUNING.tagsNarrow : TUNING.tagsWide; }

    function spawnTag(wish, fresh) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "wtag" + (fresh ? " is-fresh" : "");
        btn.setAttribute("aria-label", WishI18n.t("wishAria", { text: wish.text.slice(0, 60) }));
        btn.append(WishCard.build(wish, "tag"));
        el.tags.append(btn);

        var z = fresh ? 1.06 : TUNING.depth[0] + Math.random() * (TUNING.depth[1] - TUNING.depth[0]);
        var width = btn.offsetWidth || 130;
        var item = {
            wish: wish, el: btn, z: z,
            x: 10 + Math.random() * Math.max(10, W - width * z - 20),
            y: -btn.offsetHeight - 30,
            h: (btn.offsetHeight || 170) * z,
            speed: (TUNING.tagSpeed[0] + Math.random() * (TUNING.tagSpeed[1] - TUNING.tagSpeed[0])) * z,
            phase: Math.random() * 6.28,
            sway: 8 + Math.random() * 16,
            tilt: reduce ? 0 : 3 + Math.random() * 6,
            spin: Math.random() * 6.28,
            paused: false, gone: false,
            // Where it lands on the painted square: decided a quarter of the way down, once the street is measured
            // (null = no painted street: it falls off the bottom of the screen).
            land: undefined
        };
        btn.style.zIndex = String(Math.round(z * 100));
        if (z < 0.82) btn.classList.add("is-far");
        // A card stops while a mouse is over it or the keyboard is on it. Not on touch: a phone has no
        // "leave", so a tapped card used to stay hanging in the air for good.
        btn.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") item.paused = true; });
        btn.addEventListener("pointerleave", function () { item.paused = false; });
        btn.addEventListener("focus", function () { if (btn.matches(":focus-visible")) item.paused = true; });
        btn.addEventListener("blur", function () { item.paused = false; });
        btn.addEventListener("click", function () {
            item.paused = false;
            btn.blur();          // the reader gives focus back when it closes; that must not stop the card again
            cb.onOpenWish && cb.onOpenWish(wish);
        });
        falling.push(item);
    }

    function nextFromPool() {
        if (!pool.length) return null;
        var onScreen = falling.map(function (f) { return f.wish.id; });
        for (var tries = 0; tries < pool.length; tries++) {
            var w = pool[poolIndex % pool.length];
            poolIndex++;
            if (onScreen.indexOf(w.id) === -1) return w;
        }
        return null;
    }

    function stepTags(dt, t) {
        if (urgent.length && falling.length < maxTags() + 2) {
            spawnTag(urgent.shift(), true);
            lastSpawn = t;
        } else if (t - lastSpawn > TUNING.tagEvery && falling.length < maxTags()) {
            var w = nextFromPool();
            if (w) {
                spawnCount++;
                if (cb.onAdCard && spawnCount % TUNING.adCardEvery === 0 && !falling.some(function (f) { return f.ad; })) spawnAdTag();
                else spawnTag(w, false);
            }
            lastSpawn = t;
        }
        for (var i = falling.length - 1; i >= 0; i--) {
            var f = falling[i];
            if (!f.paused) {
                f.y += f.speed * dt * (reduce ? 0.5 : 1);
                f.phase += dt * 0.9;
            }
            // Cards turn a little in 3D as they flutter down.
            var x = f.x + Math.sin(f.phase) * f.sway + pointer.x * TUNING.parallax * f.z;
            var rot = Math.sin(f.phase * 0.8) * f.tilt;
            var turn = reduce ? 0 : Math.sin(f.phase * 0.6 + f.spin) * 18;
            if (f.land === undefined && f.y > H * 0.25) f.land = window.WishStreet ? WishStreet.landing(f.z) : null;
            if (f.land && !f.gone && f.y + f.h >= f.land.y) {
                // It touched the ground: the street takes it over (lies down, waits for the broom).
                falling.splice(i, 1);
                WishStreet.lay(f.el, f.wish, x + f.el.offsetWidth / 2, f.land);
                continue;
            }
            f.el.style.transform = "translate3d(" + x.toFixed(1) + "px," + f.y.toFixed(1) + "px,0) scale(" + f.z.toFixed(3) + ") rotate(" + rot.toFixed(2) + "deg) rotateY(" + turn.toFixed(1) + "deg)";
            // Cards keep falling past the ground and leave through the bottom of the screen.
            // (Later: lie down on the painted ground and get swept into piles.)
            if (f.y > H + 20) { falling.splice(i, 1); f.el.remove(); }
        }
    }

    // ---------- Santa and gifts ----------
    var flight = null;

    function scheduleSanta(delay) { setTimeout(startFlight, delay); }

    function startFlight() {
        if (document.hidden) { scheduleSanta(4000); return; }
        if (flight) { scheduleSanta(6000); return; }     // already flying (e.g. started by the filming tool)
        var leftToRight = Math.random() > 0.35;
        flight = { start: performance.now(), dir: leftToRight ? 1 : -1, baseY: Math.max(120, H * (0.2 + Math.random() * 0.12)), drops: 0, clicks: 0, said: false };
        el.santa.hidden = false;
        el.santa.classList.toggle("is-flipped", !leftToRight);
    }

    function santaPos(t) {
        var p = (t - flight.start) / TUNING.santaFlight;
        // Inside the 2.5D painting (wish-depth.js) Santa follows the painted view; use where it put him.
        if (flight.box) return { p: p, x: flight.box.x, y: flight.box.y };
        var span = W + 420;
        var x = flight.dir > 0 ? -260 + p * span : W + 160 - p * span;
        var y = flight.baseY + Math.sin(p * Math.PI * 3) * 16 - Math.sin(p * Math.PI) * 34;
        return { p: p, x: x, y: y };
    }

    function stepSanta(t) {
        if (!flight) return;
        var p = (t - flight.start) / TUNING.santaFlight;
        // The painting draws Santa itself (hidden behind nearer houses); the button only stays on top for clicks.
        flight.box = window.WishDepth ? WishDepth.santa({ p: p, dir: flight.dir }) : null;
        if (flight.box) el.santa.style.width = flight.box.w.toFixed(1) + "px";
        var s = santaPos(t);
        el.santa.style.transform = "translate3d(" + s.x.toFixed(1) + "px," + s.y.toFixed(1) + "px,0)";
        if (!reduce && Math.random() < 0.75) trail(s);
        maskGlobe(s);
        sayStep(s, t);
        if (s.p >= 1) {
            flight = null;
            maskGlobe(null);
            sayHide();
            if (window.WishDepth) WishDepth.santa(null);
            el.santa.hidden = true;
            scheduleSanta(TUNING.santaEvery[0] + Math.random() * (TUNING.santaEvery[1] - TUNING.santaEvery[0]));
        }
    }

    // The light globe hangs nearer to the street than Santa flies, so Santa passes IN FRONT of it:
    // the globe gets a mask shaped like the sleigh picture (mirrored when he flies left).
    var globeEl = null, sleighMask = { right: "", left: "" };
    function prepareSleighMask() {
        if (!WishArt.has("sleigh")) return;
        var img = new Image();
        img.onload = function () {
            sleighMask.right = 'url("' + img.src + '")';
            try {
                var c = document.createElement("canvas");
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                var ctx = c.getContext("2d");
                ctx.translate(c.width, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0);
                sleighMask.left = 'url("' + c.toDataURL("image/png") + '")';
            } catch (e) { sleighMask.left = sleighMask.right; }
        };
        img.src = WishArt.url("sleigh");
    }
    function maskGlobe(s) {
        globeEl = globeEl || document.getElementById("wishOrb");
        if (!globeEl) return;
        if (!s || !sleighMask.right) { globeEl.classList.remove("is-behind"); return; }
        var g = globeEl.getBoundingClientRect(), sky = el.sky.getBoundingClientRect();
        var w = el.santa.offsetWidth, h = el.santa.offsetHeight;
        var x = s.x + sky.left - g.left, y = s.y + sky.top - g.top;
        if (x > g.width || y > g.height || x + w < 0 || y + h < 0) { globeEl.classList.remove("is-behind"); return; }
        globeEl.style.setProperty("--sleigh", flight.dir > 0 ? sleighMask.right : sleighMask.left);
        globeEl.style.setProperty("--sx", x.toFixed(1) + "px");
        globeEl.style.setProperty("--sy", y.toFixed(1) + "px");
        globeEl.style.setProperty("--sw", w.toFixed(1) + "px");
        globeEl.style.setProperty("--sh", h.toFixed(1) + "px");
        globeEl.classList.add("is-behind");
    }

    // Santa's greeting: "Merry Christmas" in the visitor's language, in script lettering.
    var sayEl = null;
    function sayStep(s, t) {
        if (!flight.said && s.p >= TUNING.santaSayAt) {
            flight.said = true;
            flight.sayUntil = t + TUNING.santaSayMs;
            sayShow();
        }
        if (!sayEl || !sayEl.classList.contains("is-on")) return;
        if (t > flight.sayUntil) { sayHide(); return; }
        var w = el.santa.offsetWidth;
        var x = Math.max(110, Math.min(W - 110, s.x + w / 2)), y = Math.max(70, s.y - 8);
        // On narrow (phone-shaped) screens the sky above Santa is where the title is: say it below him instead.
        var below = W < 700;
        if (below) y = s.y + el.santa.offsetHeight + 6;
        // Glide after Santa smoothly (no bobbing) and land on whole pixels, so the letters don't shiver.
        if (!flight.sayPos) flight.sayPos = { x: x, y: y };
        flight.sayPos.x += (x - flight.sayPos.x) * 0.12;
        flight.sayPos.y += (y - flight.sayPos.y) * 0.03;
        sayEl.style.transform = "translate3d(" + Math.round(flight.sayPos.x) + "px," + Math.round(flight.sayPos.y) + "px,0) translate(-50%," + (below ? "0" : "-100%") + ")";
    }
    function sayShow() {
        if (!sayEl) {
            sayEl = document.createElement("div");
            sayEl.className = "santa-say";
            sayEl.setAttribute("aria-live", "polite");
            sayEl.innerHTML = '<b></b><span></span>';
            el.sky.append(sayEl);
        }
        sayEl.querySelector("b").textContent = WishI18n.t("santaGreeting");
        sayEl.querySelector("span").textContent = "";
        sayEl.classList.add("is-on");
    }
    function sayHide() { if (sayEl) sayEl.classList.remove("is-on"); }

    // Switching language re-labels what is already on screen (secret cards, Santa's greeting).
    document.addEventListener("wish:lang", function () {
        document.querySelectorAll(".wad-title").forEach(function (n) { n.textContent = WishI18n.t("adCardTitle"); });
        document.querySelectorAll(".wad-hint").forEach(function (n) { n.textContent = WishI18n.t("adCardHint"); });
        document.querySelectorAll(".wtag--ad, .hspread-card.is-ad").forEach(function (n) { n.setAttribute("aria-label", WishI18n.t("adCardAria")); });
        if (sayEl) sayEl.querySelector("b").textContent = WishI18n.t("santaGreeting");
    });

    // Golden sparkle dust behind the sleigh.
    function trail(s) {
        var w = el.santa.offsetWidth;
        // Start where the painted tail fades out (lower left of the picture, mirrored when he flies left).
        var x = s.x + (flight.dir > 0 ? w * 0.1 : w * 0.9) + (Math.random() - 0.5) * w * 0.05;
        var y = s.y + el.santa.offsetHeight * 0.74 + (Math.random() - 0.5) * el.santa.offsetHeight * 0.08;
        if (flight.box && WishDepth.hiddenAt(x, y)) return;   // no sparkles in front of a roof that hides him
        var d = document.createElement("span");
        d.className = "wtrail" + (flight.box ? " is-far" : "");
        d.style.left = x + "px";
        d.style.top = y + "px";
        el.gifts.append(d);
        setTimeout(function () { d.remove(); }, 1200);
    }

    var gifts = [];
    var GIFT_HUES = [0, 120, 200, 40];

    function giftMarkup() {
        if (WishArt.has("gift")) {
            var name = WishArt.has("gift-2") && Math.random() < 0.5 ? "gift-2" : "gift";
            return '<img src="' + WishArt.url(name) + '" alt="" draggable="false">';
        }
        return '<svg viewBox="0 0 48 48" aria-hidden="true">' +
            '<rect x="6" y="18" width="36" height="26" rx="3" fill="#9e1f2b"/>' +
            '<rect x="3" y="12" width="42" height="9" rx="2.5" fill="#b8293a"/>' +
            '<rect x="21" y="12" width="6" height="32" fill="#e9c46a"/>' +
            '<path d="M24 12c-4-7-13-6-11-1 1 3 7 2 11 1zm0 0c4-7 13-6 11-1-1 3-7 2-11 1z" fill="#e9c46a"/></svg>';
    }

    function dropGift() {
        if (!flight || flight.drops >= TUNING.giftsPerFlight) return;
        flight.drops++;
        var s = santaPos(performance.now());
        var gift = document.createElement("button");
        gift.type = "button";
        gift.className = "wgift";
        gift.setAttribute("aria-label", WishI18n.t("giftOpen"));
        gift.innerHTML = giftMarkup();
        gift.style.setProperty("--hue", GIFT_HUES[flight.drops % GIFT_HUES.length] + "deg");
        el.gifts.append(gift);
        var g = {
            el: gift,
            x: s.x + el.santa.offsetWidth * 0.55,
            y: s.y + el.santa.offsetHeight * 0.5,
            vx: flight.dir * (40 + Math.random() * 30), vy: -40,
            spin: (Math.random() - 0.5) * 300, rot: 0,
            landed: false, born: performance.now()
        };
        gift.addEventListener("click", function () {
            if (!g.landed) return;
            burst(g.x + 26, g.y + 24, 0.9);
            sparkle(g.x + 27, g.y + 27, 16);
            removeGift(g);
            cb.onGift && cb.onGift({ x: g.x + 27, y: g.y + 27 });
        });
        if (window.ullimTrack) ullimTrack("gift_drop");
        gifts.push(g);
    }

    function removeGift(g) {
        g.el.classList.add("is-open");
        setTimeout(function () { g.el.remove(); }, 400);
        gifts.splice(gifts.indexOf(g), 1);
    }

    function stepGifts(dt, t) {
        for (var i = gifts.length - 1; i >= 0; i--) {
            var g = gifts[i];
            if (!g.landed) {
                g.vy += 520 * dt;
                g.x += g.vx * dt; g.y += g.vy * dt; g.rot += g.spin * dt;
                var floor = groundY - 54 + (i % 3) * 6;
                if (g.y >= floor) {
                    g.y = floor;
                    if (Math.abs(g.vy) > 140) { g.vy *= -0.35; g.vx *= 0.5; g.spin *= 0.4; }
                    else { g.landed = true; g.rot = 0; g.el.classList.add("is-landed"); }
                }
                g.x = Math.max(4, Math.min(W - 60, g.x));
            }
            g.el.style.transform = "translate3d(" + g.x.toFixed(1) + "px," + g.y.toFixed(1) + "px,0) rotate(" + g.rot.toFixed(1) + "deg)";
            if (t - g.born > TUNING.giftLifetime) removeGift(g);
        }
    }

    // ---------- light effects ----------
    function sparkle(x, y, n) {
        if (reduce) n = Math.min(n, 4);
        for (var i = 0; i < n; i++) {
            var s = document.createElement("span");
            s.className = "wspark";
            var a = Math.random() * 6.28, d = 30 + Math.random() * 80;
            s.style.left = x + "px";
            s.style.top = y + "px";
            s.style.setProperty("--dx", (Math.cos(a) * d).toFixed(0) + "px");
            s.style.setProperty("--dy", (Math.sin(a) * d).toFixed(0) + "px");
            s.style.animationDelay = (Math.random() * 140).toFixed(0) + "ms";
            document.body.append(s);
            setTimeout(function (node) { node.remove(); }, 1300, s);
        }
    }

    // A ring of light with soft rays, used when a wish reaches the tree or a gift opens.
    function burst(x, y, scale) {
        var b = document.createElement("span");
        b.className = "wburst";
        b.style.left = x + "px";
        b.style.top = y + "px";
        b.style.setProperty("--s", String(scale || 1));
        b.innerHTML = '<span class="wburst-rays"></span><span class="wburst-ring"></span><span class="wburst-core"></span>';
        document.body.append(b);
        setTimeout(function () { b.remove(); }, 1800);
        sparkle(x, y, Math.round(26 * (scale || 1)));
    }

    function orb(from, to, done) {
        var o = document.createElement("span");
        o.className = "worb";
        document.body.append(o);
        if (reduce || !o.animate) { o.remove(); done(); return; }
        var midX = (from.x + to.x) / 2 + (to.x > from.x ? -80 : 80);
        var midY = Math.min(from.y, to.y) - 160;
        var anim = o.animate([
            { transform: "translate(" + from.x + "px," + from.y + "px) scale(.6)", opacity: 0 },
            { transform: "translate(" + from.x + "px," + (from.y - 30) + "px) scale(1.2)", opacity: 1, offset: 0.12 },
            { transform: "translate(" + midX + "px," + midY + "px) scale(1)", opacity: 1, offset: 0.55 },
            { transform: "translate(" + to.x + "px," + to.y + "px) scale(.5)", opacity: 1 }
        ], { duration: 1300, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" });
        var trailTimer = setInterval(function () {
            var r = o.getBoundingClientRect();
            sparkle(r.left + r.width / 2, r.top + r.height / 2, 2);
        }, 60);
        anim.onfinish = function () { clearInterval(trailTimer); o.remove(); done(); };
    }

    function starPoint() {
        if (WishArt.has("tree") || WishArt.has("tree-giant")) {
            var r = el.treeImg.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height * 0.06 };
        }
        var s = el.star.getBoundingClientRect();
        return { x: s.left + s.width / 2, y: s.top + s.height / 2 };
    }

    function celebrate() {
        shake(el.tree, "is-blessed");
        var p = starPoint();
        burst(p.x, p.y, 1);
    }

    // ---------- loop ----------
    var last = performance.now();
    function frame(t) {
        var dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        if (FILM && !reduce) {
            var sec = t / 1000;
            pointer.mouse = true;           // the 2.5D layer follows this sway instead of its own
            pointer.tx = Math.sin(sec * 2 * Math.PI / FILM_SWAY.px) * FILM_SWAY.x;
            pointer.ty = Math.sin(sec * 2 * Math.PI / FILM_SWAY.py + 1) * FILM_SWAY.y;
        }
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3);
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
        if (window.WishDepth) WishDepth.setPointer(pointer.x, pointer.y, !!pointer.mouse);
        // Only touch CSS when the pointer really moved: changing a CSS variable restyles the whole scene.
        if (!reduce && (Math.abs(pointer.x - pointer.sx) > 0.004 || Math.abs(pointer.y - pointer.sy) > 0.004)) {
            pointer.sx = pointer.x; pointer.sy = pointer.y;
            el.sky.style.setProperty("--px", pointer.x.toFixed(3));
            el.sky.style.setProperty("--py", pointer.y.toFixed(3));
        }

        var storm = t < blizzardUntil;
        backCtx.clearRect(0, 0, W, H);
        stepSnow(far, reduce ? 40 : (storm ? TUNING.blizzard : Math.round(TUNING.snowFar * Math.min(1, W / 1200) + 30)), "far", backCtx, dt, t);

        frontCtx.clearRect(0, 0, W, H);
        drawBokeh(frontCtx, dt, t);
        // The painted background already has its own bulb garlands; draw ours only without it.
        if (!WishArt.has("bg-wide")) drawLights(frontCtx, t);
        stepSnow(near, reduce ? 0 : (storm ? TUNING.blizzardNear : TUNING.snowNear), "near", frontCtx, dt, t);

        placeTree();
        stepTags(dt, t);
        stepSanta(t);
        stepGifts(dt, t);
        requestAnimationFrame(frame);
    }

    function sizeCanvas(c, ctx) {
        c.width = W * dpr; c.height = H * dpr;
        c.style.width = W + "px"; c.style.height = H + "px";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function resize() {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        W = el.sky.clientWidth;
        H = el.sky.clientHeight;
        sizeCanvas(el.back, backCtx);
        sizeCanvas(el.front, frontCtx);
        var ground = el.ground.getBoundingClientRect();
        groundY = ground.top + ground.height * 0.35;
        bokeh = [];
    }

    // ---------- the giant tree's spot in the painting ----------
    // Picture coordinates (0..1 across the painting, 0 = top): u = centre of the trunk, v = where it meets
    // the ground, h = tree height as a share of the painting's height. It stands in the street between the stalls.
    var TREE_SPOT = {
        "bg-wide": { u: 0.63, v: 0.69, h: 0.5 },
        "bg-tall": { u: 0.58, v: 0.645, h: 0.3 }
    };
    var treeKey = "";

    // Same fit as the CSS background (cover, bottom aligned) when the 2.5D layer is not running.
    function coverView() {
        if (!WishArt.has("bg-wide") && !WishArt.has("bg-tall")) return null;
        var pic = WishArt.pickBg(W, H);
        var aspect = pic === "bg-tall" ? 1536 / 2752 : 2752 / 1536, screen = W / H, sx = 1, sy = 1;
        if (screen > aspect) sy = aspect / screen; else sx = screen / aspect;
        return { sx: sx, sy: sy, ox: (1 - sx) / 2, oy: (1 - sy) * 0.8, pic: pic };
    }

    function placeTree() {
        if (!WishArt.has("tree-giant") || !W || !H) return;
        var v = (window.WishDepth && WishDepth.view()) || coverView();
        if (!v) return;
        var spot = TREE_SPOT[v.pic] || TREE_SPOT["bg-wide"];
        var x = (spot.u - v.ox) / v.sx * W, y = (spot.v - v.oy) / v.sy * H, h = spot.h / v.sy * H;
        var key = Math.round(x) + "," + Math.round(y) + "," + Math.round(h);
        if (key === treeKey) return;
        treeKey = key;
        el.sky.style.setProperty("--tree-h", h.toFixed(1) + "px");
        [el.tree, el.treeGlow].forEach(function (n) {
            if (!n) return;
            n.style.left = x.toFixed(1) + "px";
            n.style.bottom = (H - y).toFixed(1) + "px";
        });
    }

    function useArt() {
        // --art lets the grounding layers (wish.css) use the picture's own outline as a mask.
        var treeName = WishArt.has("tree-giant") ? "tree-giant" : (WishArt.has("tree") ? "tree" : "");
        document.documentElement.classList.toggle("has-tree-giant", treeName === "tree-giant");
        if (treeName) {
            document.documentElement.classList.add("has-tree");
            el.treeImg.src = WishArt.url(treeName);
            el.treeImg.parentElement.style.setProperty("--art", "url('" + WishArt.url(treeName) + "')");
        }
        if (WishArt.has("globe")) {
            el.globeImg.src = WishArt.url("globe");
            el.globeImg.parentElement.style.setProperty("--art", "url('" + WishArt.url("globe") + "')");
        }
        if (WishArt.has("sleigh")) { el.santaImg.src = WishArt.url("sleigh"); prepareSleighMask(); }
        if (window.WishDepth) {
            WishDepth.init();
            // Tree, its glow and the globe slide exactly with the painted ground they stand on.
            var tree = document.getElementById("wishTree");
            WishDepth.pin(tree);
            WishDepth.pin(document.querySelector(".tree-glow"), tree);
            WishDepth.pin(document.getElementById("wishGlobe"));
        }
        if (window.WishGlobe) WishGlobe.init();
        if (window.WishStreet) WishStreet.init({
            onOpenWish: function (w) { cb.onOpenWish && cb.onOpenWish(w); },
            onRandom: function () { (cb.onRandom || cb.onTree)(); }
        });
        resize();
    }

    function shake(node, cls) {
        node.classList.remove(cls);
        void node.offsetWidth;
        node.classList.add(cls);
    }

    function init(handlers) {
        cb = handlers || {};
        el.sky = document.getElementById("wishSky");
        el.treeGlow = document.querySelector(".tree-glow");
        el.tags = document.getElementById("wishTags");
        el.gifts = document.getElementById("wishGifts");
        el.back = document.getElementById("wishSnowBack");
        el.front = document.getElementById("wishFront");
        el.santa = document.getElementById("wishSanta");
        el.tree = document.getElementById("wishTree");
        el.globe = document.getElementById("wishGlobe");
        el.star = document.getElementById("wishStar");
        el.ground = document.getElementById("wishGround");
        el.treeImg = document.getElementById("treeImg");
        el.globeImg = document.getElementById("globeImg");
        el.santaImg = document.getElementById("santaImg");
        backCtx = el.back.getContext("2d");
        frontCtx = el.front.getContext("2d");

        resize();
        window.addEventListener("resize", resize);
        window.addEventListener("pointermove", function (e) {
            if (FILM || e.pointerType !== "mouse") return;
            pointer.mouse = true;
            pointer.tx = (e.clientX / W - 0.5) * 2;
            pointer.ty = (e.clientY / H - 0.5) * 2;
        });

        // Santa wobbles on every click; after a few clicks he lets a gift fall.
        el.santa.addEventListener("click", function () {
            shake(el.santa, "is-ho");
            if (window.ullimTrack) ullimTrack("santa_click");
            if (!flight) return;
            flight.clicks++;
            var s = santaPos(performance.now());
            sparkle(s.x + el.santa.offsetWidth * 0.5, s.y + el.santa.offsetHeight * 0.5, 5);
            if (flight.clicks % TUNING.santaClicksPerGift === 0) dropGift();
        });
        el.tree.addEventListener("click", function () { shake(el.tree, "is-shiver"); cb.onTree && cb.onTree(); });
        el.globe.addEventListener("click", function () {
            shake(el.globe, "is-shake");
            blizzard(8000);
            listenShake();
        });
        listenShake();

        WishArt.ready(useArt);
        scheduleSanta(TUNING.santaFirst);
        requestAnimationFrame(frame);
    }

    function setPool(list) {
        pool = list.slice(); poolIndex = 0; lastSpawn = 0;
        if (window.WishGlobe) WishGlobe.glow(list.map(function (w) { return w.region; }));
    }

    function addWish(wish) {
        if (window.WishGlobe) WishGlobe.ping(wish.region);
        if (pool.some(function (w) { return w.id === wish.id; })) return;
        pool.unshift(wish);
        if (pool.length > 30) pool.length = 30;
        urgent.push(wish);
    }

    function removeWish(id) {
        pool = pool.filter(function (w) { return w.id !== id; });
        urgent = urgent.filter(function (w) { return w.id !== id; });
        falling.forEach(function (f) {
            if (f.wish.id === id && !f.gone) { f.gone = true; f.y = H + 400; f.el.remove(); }
        });
        if (window.WishStreet) WishStreet.remove(id);
    }

    // Shaking the phone shakes the snow globe too.
    var shakeOn = false, lastShake = 0;
    function listenShake() {
        if (shakeOn || !window.DeviceMotionEvent) return;
        function start() {
            shakeOn = true;
            window.addEventListener("devicemotion", function (e) {
                var a = e.accelerationIncludingGravity || e.acceleration;
                if (!a) return;
                var force = Math.abs(a.x || 0) + Math.abs(a.y || 0) + Math.abs(a.z || 0);
                var now = performance.now();
                if (force > 38 && now - lastShake > 2500) {
                    lastShake = now;
                    shake(el.globe, "is-shake");
                    blizzard(8000);
                }
            });
        }
        if (typeof DeviceMotionEvent.requestPermission === "function") {
            // iPhone: only allowed from a tap; the snow globe tap calls this again.
            DeviceMotionEvent.requestPermission().then(function (p) { if (p === "granted") start(); }).catch(function () {});
        } else start();
    }

    function blizzard(ms) {
        var now = performance.now();
        if (now >= blizzardUntil) { stormDir = Math.random() < 0.5 ? -1 : 1; stormSeed = now; }
        blizzardUntil = now + ms;
        // Throw a burst of snow in at once (from all over the screen), so it starts as a real flurry.
        for (var i = 0; i < 260 && !reduce; i++) { var f = flake("far", false); f.x = Math.random() * W; f.y = Math.random() * H; far.push(f); }
        if (window.ullimTrack) ullimTrack("snowglobe_shake");
    }

    window.WishScene = {
        init: init, setPool: setPool, addWish: addWish, removeWish: removeWish,
        setTotal: function (n) { if (window.WishStreet) WishStreet.setTotal(n); },
        blizzard: blizzard, starPoint: starPoint, celebrate: celebrate,
        santaNow: function () { if (!flight) startFlight(); },          // filming tool (film.html)
        sparkle: sparkle, burst: burst, orb: orb, reduceMotion: reduce
    };
})();
