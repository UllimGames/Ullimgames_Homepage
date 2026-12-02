/**
 * The light-particle globe hanging in the night sky, right of the big tree.
 *
 * Thousands of small lights make the continents (real coastlines: Natural Earth "land 110m", public domain,
 * via the world-atlas package on the jsDelivr CDN). It turns slowly.
 * When a wish arrives, the globe turns to that country, the country flashes and a firework of light
 * particles bursts out of it; the sparks then gather in front of the globe into that country's flag
 * (made of the same kind of lights), wave a moment, and fall away like spent sparks.
 * Countries of recent wishes keep a soft glow. Clicking the globe shows the visitor's own country the same way.
 *
 * Drawn with WebGL on a black canvas that is blended with "screen" (wish.css), so the lights simply add
 * to the painting. Without WebGL the globe stays hidden.
 *
 * WishGlobe.init()           after WishArt is ready
 * WishGlobe.ping(region)     a new wish from this country (two-letter code, e.g. "KR")
 * WishGlobe.glow(regions)    soft lights for these countries (recent wishes)
 */
(function () {
    "use strict";

    var TUNING = {
        // Painted spot of the globe's centre: u = across, v = down, d = diameter (shares of the painting's height).
        // In the open sky left of the tree (the right side already has the broom and the heap).
        // On narrow screens it is pulled in so it stays whole on screen.
        spot: { "bg-wide": { u: 0.455, v: 0.2, d: 0.2 }, "bg-tall": { u: 0.3, v: 0.38, d: 0.1 } },
        firework: {
            flagCols: 44,        // light particles across the flag (rows follow the flag's 4:3 shape)
            flagWidth: 2.3,      // flag width = this × globe radius
            burstMs: 650,        // sparks fly out of the country
            gatherMs: 800,       // sparks gather into the flag
            holdMs: 1500,        // flag waves
            fallMs: 1100         // sparks fall and fade
        },
        points: 7000,         // lights tried over the sphere (about a third land on continents)
        oceanEvery: 9,        // keep 1 in N ocean lights, very faint, so the ball shape still reads
        spin: 0.05,           // radians per second while idle (one turn in about 2 minutes)
        tilt: 0.38,           // the globe leans back a little (radians)
        turnMs: 1300,         // turning to a new wish's country
        holdMs: 1700,         // staying on it before spinning on
        landColor: [1.0, 0.76, 0.42],
        oceanColor: [0.45, 0.62, 1.0],
        flashColor: [1.0, 0.96, 0.82]
    };
    var LAND_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json";

    // Rough centre of each country (latitude, longitude). Unknown codes simply do not turn the globe.
    var C = {
        KR: [36.5, 127.8], KP: [40.3, 127.4], JP: [36.2, 138.3], CN: [35.9, 104.2], TW: [23.7, 121], HK: [22.3, 114.2],
        MN: [46.9, 103.8], VN: [14.1, 108.3], TH: [15.9, 100.9], PH: [12.9, 121.8], ID: [-0.8, 113.9], MY: [4.2, 102],
        SG: [1.35, 103.8], IN: [20.6, 79], PK: [30.4, 69.3], BD: [23.7, 90.4], LK: [7.9, 80.8], NP: [28.4, 84.1],
        KH: [12.6, 105], MM: [21.9, 96], LA: [19.9, 102.5], AU: [-25.3, 133.8], NZ: [-40.9, 174.9],
        US: [39.8, -98.6], CA: [56.1, -106.3], MX: [23.6, -102.6], GT: [15.8, -90.2], CU: [21.5, -77.8],
        BR: [-14.2, -51.9], AR: [-38.4, -63.6], CL: [-35.7, -71.5], CO: [4.6, -74.3], PE: [-9.2, -75], VE: [6.4, -66.6],
        EC: [-1.8, -78.2], UY: [-32.5, -55.8], BO: [-16.3, -63.6], PY: [-23.4, -58.4],
        GB: [55.4, -3.4], IE: [53.4, -8.2], FR: [46.2, 2.2], DE: [51.2, 10.5], ES: [40.5, -3.7], PT: [39.4, -8.2],
        IT: [41.9, 12.6], NL: [52.1, 5.3], BE: [50.5, 4.5], CH: [46.8, 8.2], AT: [47.5, 14.6], PL: [51.9, 19.1],
        CZ: [49.8, 15.5], SE: [60.1, 18.6], NO: [60.5, 8.5], FI: [61.9, 25.7], DK: [56.3, 9.5], IS: [65, -19],
        GR: [39.1, 21.8], TR: [39, 35.2], RU: [61.5, 105.3], UA: [48.4, 31.2], RO: [45.9, 25], HU: [47.2, 19.5],
        BG: [42.7, 25.5], RS: [44, 21], HR: [45.1, 15.2], SK: [48.7, 19.7], SI: [46.15, 15], LT: [55.2, 23.9],
        LV: [56.9, 24.6], EE: [58.6, 25], BY: [53.7, 28], IL: [31, 34.9], SA: [23.9, 45.1], AE: [23.4, 53.8],
        IR: [32.4, 53.7], IQ: [33.2, 43.7], QA: [25.35, 51.2], KZ: [48, 66.9], UZ: [41.4, 64.6],
        EG: [26.8, 30.8], ZA: [-30.6, 22.9], NG: [9.1, 8.7], KE: [0, 37.9], ET: [9.1, 40.5], MA: [31.8, -7.1],
        GH: [7.9, -1], TZ: [-6.4, 34.9], DZ: [28, 1.7], TN: [33.9, 9.5]
    };

    var box, canvas, gl, prog, baseBuf, hiBuf, baseCount = 0, loc = {}, uni = {};
    var W = 0, H = 0, R = 0, dpr = 1, ready = false;
    var yaw = 0, tilt = TUNING.tilt, turn = null, queue = [], last = 0;
    var glows = {};          // region → strength 0..1 (recent wishes)
    var flashes = [];        // { lat, lon, t0 }
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

    var VERT = [
        "attribute vec3 pos; attribute float size; attribute float bright; attribute float kind;",
        "uniform float yaw; uniform float tilt; uniform float radius; uniform float dpr;",
        "varying float vAlpha; varying float vKind;",
        "void main(){",
        "  float cy = cos(yaw), sy = sin(yaw);",
        "  vec3 p = vec3(pos.x * cy + pos.z * sy, pos.y, -pos.x * sy + pos.z * cy);",   // spin around the axis
        "  float ct = cos(tilt), st = sin(tilt);",
        "  p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);",                    // lean back
        "  float front = p.z * 0.5 + 0.5;",                                             // 1 = facing us
        "  vAlpha = bright * mix(0.08, 1.0, smoothstep(0.3, 0.8, front));",
        "  vKind = kind;",
        "  gl_Position = vec4(p.x * radius, p.y * radius, 0.0, 1.0);",
        "  gl_PointSize = size * dpr * mix(0.6, 1.15, front);",
        "}"
    ].join("\n");
    var FRAG = [
        "precision mediump float;",
        "varying float vAlpha; varying float vKind;",
        "uniform vec3 land; uniform vec3 ocean; uniform vec3 flash;",
        "void main(){",
        "  float d = length(gl_PointCoord - 0.5);",
        "  float a = smoothstep(0.5, 0.0, d) * vAlpha;",
        "  vec3 c = vKind < 0.5 ? land : (vKind < 1.5 ? ocean : flash);",
        "  gl_FragColor = vec4(c * a, 1.0);",
        "}"
    ].join("\n");

    function sphere(lat, lon) {
        var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
        return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
    }

    // ---------- coastlines: TopoJSON → a small land/sea map ----------
    function landMask(topo) {
        var w = 720, h = 360;
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        var ctx = c.getContext("2d");
        var tf = topo.transform, arcs = topo.arcs.map(function (arc) {
            var x = 0, y = 0;
            return arc.map(function (p) {
                x += p[0]; y += p[1];
                return tf ? [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]] : [p[0], p[1]];
            });
        });
        function ring(indexes) {
            var pts = [];
            indexes.forEach(function (i) {
                var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
                pts = pts.concat(pts.length ? a.slice(1) : a);
            });
            return pts;
        }
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        var geoms = topo.objects.land.geometries || [topo.objects.land];
        geoms.forEach(function (g) {
            var polys = g.type === "Polygon" ? [g.arcs] : (g.type === "MultiPolygon" ? g.arcs : []);
            polys.forEach(function (poly) {
                poly.forEach(function (r) {
                    ring(r).forEach(function (p, k) {
                        var x = (p[0] + 180) / 360 * w, y = (90 - p[1]) / 180 * h;
                        if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
                    });
                    ctx.closePath();
                });
            });
        });
        ctx.fill("evenodd");
        var data = ctx.getImageData(0, 0, w, h).data;
        return function (lat, lon) {
            var x = Math.min(w - 1, Math.floor((lon + 180) / 360 * w)), y = Math.min(h - 1, Math.floor((90 - lat) / 180 * h));
            return data[(y * w + x) * 4] > 128;
        };
    }

    function buildPoints(isLand) {
        var out = [], n = TUNING.points, golden = Math.PI * (3 - Math.sqrt(5)), ocean = 0;
        for (var i = 0; i < n; i++) {
            var y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), th = golden * i;
            var x = Math.cos(th) * r, z = Math.sin(th) * r;
            var lat = Math.asin(y) * 180 / Math.PI, lon = Math.atan2(x, z) * 180 / Math.PI;
            var land = isLand ? isLand(lat, lon) : (i % 3 === 0);
            if (land) out.push(x, y, z, 3.2, 1.0 + Math.random() * 0.4, 0);
            else if (++ocean % TUNING.oceanEvery === 0) out.push(x, y, z, 2.0, 0.3, 1);
        }
        return new Float32Array(out);
    }

    // ---------- drawing ----------
    function attribs(buf) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        var stride = 6 * 4;
        gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(loc.size, 1, gl.FLOAT, false, stride, 12);
        gl.vertexAttribPointer(loc.bright, 1, gl.FLOAT, false, stride, 16);
        gl.vertexAttribPointer(loc.kind, 1, gl.FLOAT, false, stride, 20);
    }

    function highlights(t) {
        var out = [];
        Object.keys(glows).forEach(function (code) {
            var c = C[code];
            if (!c) return;
            var p = sphere(c[0], c[1]);
            out.push(p[0], p[1], p[2], 9, 0.35 + glows[code] * 0.25 + Math.sin(t / 700 + c[1]) * 0.08, 2);
        });
        flashes = flashes.filter(function (f) { return t - f.t0 < 2600; });
        flashes.forEach(function (f) {
            var k = (t - f.t0) / 2600, p = sphere(f.lat, f.lon);
            out.push(p[0], p[1], p[2], 14 + 46 * k, (1 - k) * 1.6, 2);
            out.push(p[0], p[1], p[2], 7, 1.2 * (1 - k * 0.5), 2);
        });
        return new Float32Array(out);
    }

    // Where a country is on screen right now (for the firework), relative to the sky.
    function screenOf(lat, lon) {
        var p = sphere(lat, lon), cy = Math.cos(yaw), sy = Math.sin(yaw);
        var x = p[0] * cy + p[2] * sy, y = p[1], z = -p[0] * sy + p[2] * cy;
        var ct = Math.cos(tilt), st = Math.sin(tilt);
        var y2 = y * ct - z * st;
        var r = canvas.getBoundingClientRect(), s = document.getElementById("wishSky").getBoundingClientRect();
        var cx = r.left + r.width / 2 - s.left, cyy = r.top + r.height / 2 - s.top;
        return { x: cx + x * R, y: cyy - y2 * R };
    }

    function ease(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }

    function draw(t) {
        if (!ready) return;
        var dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        if (!turn && queue.length) startTurn(queue.shift(), t);
        if (turn) {
            var k = Math.min(1, (t - turn.t0) / TUNING.turnMs), e = ease(k);
            yaw = turn.fromYaw + (turn.toYaw - turn.fromYaw) * e;
            tilt = turn.fromTilt + (turn.toTilt - turn.fromTilt) * e;
            if (k >= 1 && !turn.fired) { turn.fired = true; fire(turn, t); }
            if (t - turn.t0 > TUNING.turnMs + TUNING.holdMs) turn = null;
        } else if (!reduce) {
            yaw += TUNING.spin * dt;
            tilt += (TUNING.tilt - tilt) * Math.min(1, dt * 0.8);
        }

        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.uniform1f(uni.yaw, yaw);
        gl.uniform1f(uni.tilt, tilt);
        attribs(baseBuf);
        gl.drawArrays(gl.POINTS, 0, baseCount);
        var hi = highlights(t);
        if (hi.length) {
            gl.bindBuffer(gl.ARRAY_BUFFER, hiBuf);
            gl.bufferData(gl.ARRAY_BUFFER, hi, gl.DYNAMIC_DRAW);
            attribs(hiBuf);
            gl.drawArrays(gl.POINTS, 0, hi.length / 6);
        }
        requestAnimationFrame(draw);
    }

    function startTurn(code, t) {
        var c = C[code];
        if (!c) return;
        // Face the country: its longitude comes to the front, by the shortest way round.
        var target = -c[1] * Math.PI / 180, full = Math.PI * 2;
        var delta = ((target - yaw) % full + full * 1.5) % full - full / 2;
        var lean = Math.max(-0.5, Math.min(0.9, c[0] * Math.PI / 180 * 0.8));
        turn = { code: code, lat: c[0], lon: c[1], t0: t, fromYaw: yaw, toYaw: yaw + delta, fromTilt: tilt, toTilt: lean, fired: false };
    }

    function fire(tn, t) {
        flashes.push({ lat: tn.lat, lon: tn.lon, t0: t });
        glows[tn.code] = 1;
        if (reduce) return;
        flagColors(tn.code, function (cells) { firework(screenOf(tn.lat, tn.lon), cells); });
    }

    // ---------- light-particle flag firework ----------
    // The flag picture (flag-icons, MIT) is read into a small grid of colours; each cell becomes one spark.
    var FLAG_URL = "https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/";
    var flagCache = {};
    function flagColors(code, done) {
        if (flagCache[code]) { done(flagCache[code]); return; }
        var cols = TUNING.firework.flagCols, rows = Math.round(cols * 3 / 4);
        var img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
            try {
                var c = document.createElement("canvas");
                c.width = cols; c.height = rows;
                var ctx = c.getContext("2d");
                ctx.drawImage(img, 0, 0, cols, rows);
                var d = ctx.getImageData(0, 0, cols, rows).data, cells = [];
                for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
                    var i = (y * cols + x) * 4;
                    // Lights only add, so dark colours are lifted a little to stay visible.
                    cells.push({ gx: x / (cols - 1) - 0.5, gy: (y / (rows - 1) - 0.5) * 0.75,
                        r: Math.min(255, d[i] * 0.85 + 40), g: Math.min(255, d[i + 1] * 0.85 + 40), b: Math.min(255, d[i + 2] * 0.85 + 40) });
                }
                flagCache[code] = cells;
                done(cells);
            } catch (e) { done(null); }
        };
        img.onerror = function () { done(null); };
        img.src = FLAG_URL + code.toLowerCase() + ".svg";
    }

    var fwCanvas, fwCtx, shows = [], fwRunning = false;
    function firework(from, cells) {
        if (!fwCanvas) {
            fwCanvas = document.createElement("canvas");
            fwCanvas.className = "wish-fireworks";
            fwCanvas.setAttribute("aria-hidden", "true");
            document.getElementById("wishSky").append(fwCanvas);
            fwCtx = fwCanvas.getContext("2d");
        }
        if (!cells) {   // no flag picture: a plain golden burst
            cells = [];
            for (var n = 0; n < 500; n++) cells.push({ gx: 0, gy: 0, r: 255, g: 214, b: 140, loose: true });
        }
        var center = { x: R * 1.35, y: R * 1.35 }, r = box.getBoundingClientRect(), s = box.parentNode.getBoundingClientRect();
        center = { x: r.left - s.left + center.x, y: r.top - s.top + center.y };
        var fw = TUNING.firework, size = R * fw.flagWidth;
        var sparks = cells.map(function (c) {
            var a = Math.random() * Math.PI * 2, sp = (0.35 + Math.random() * 0.65) * R * 2.2;
            return {
                bx: from.x + Math.cos(a) * sp, by: from.y + Math.sin(a) * sp * 0.85,   // where the burst throws it
                tx: center.x + c.gx * size, ty: center.y + c.gy * size,                // its place in the flag
                gx: c.gx, col: "rgb(" + (c.r | 0) + "," + (c.g | 0) + "," + (c.b | 0) + ")",
                loose: c.loose, tw: Math.random() * 6.28, vy: Math.random() * 0.5
            };
        });
        shows.push({ t0: performance.now(), from: from, sparks: sparks, size: size });
        box.classList.add("is-showing");
        if (!fwRunning) { fwRunning = true; requestAnimationFrame(fwDraw); }
    }

    function fwDraw(now) {
        var sky = fwCanvas.parentNode, w = sky.clientWidth, h = sky.clientHeight, k = Math.min(2, window.devicePixelRatio || 1);
        if (fwCanvas.width !== Math.round(w * k) || fwCanvas.height !== Math.round(h * k)) {
            fwCanvas.width = Math.round(w * k); fwCanvas.height = Math.round(h * k);
        }
        var ctx = fwCtx, fw = TUNING.firework;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = "lighter";
        var t1 = fw.burstMs, t2 = t1 + fw.gatherMs, t3 = t2 + fw.holdMs, t4 = t3 + fw.fallMs;
        shows = shows.filter(function (sh) { return now - sh.t0 < t4; });
        shows.forEach(function (sh) {
            var t = now - sh.t0, dot = Math.max(1.6, sh.size / TUNING.firework.flagCols * 0.62);
            sh.sparks.forEach(function (p) {
                var x, y, a = 1;
                if (t < t1) {                       // burst out of the country, slowing down
                    var e = 1 - Math.pow(1 - t / t1, 3);
                    x = sh.from.x + (p.bx - sh.from.x) * e; y = sh.from.y + (p.by - sh.from.y) * e;
                    a = 0.5 + 0.5 * (t / t1);
                } else if (t < t2 && !p.loose) {    // gather into the flag
                    var g = ease((t - t1) / fw.gatherMs);
                    x = p.bx + (p.tx - p.bx) * g; y = p.by + (p.ty - p.by) * g;
                } else if (t < t3 && !p.loose) {    // the flag waves
                    var wt = (t - t2) / 1000;
                    x = p.tx; y = p.ty + Math.sin(p.gx * 7 - wt * 5) * sh.size * 0.035 * (p.gx + 0.6);
                    a = 0.8 + 0.2 * Math.sin(p.tw + wt * 9);
                } else {                            // spent sparks fall and fade
                    var f = (t - (p.loose ? t1 : t3)) / 1000, end = p.loose ? t4 - t1 : fw.fallMs;
                    var sx = p.loose ? p.bx : p.tx, sy = p.loose ? p.by : p.ty + Math.sin(p.gx * 7 - (t3 - t2) / 200) * sh.size * 0.035 * (p.gx + 0.6);
                    x = sx + Math.sin(p.tw) * f * 8; y = sy + (p.vy * 20 + 60 * f) * f;
                    a = Math.max(0, 1 - f * 1000 / end);
                }
                ctx.globalAlpha = a * 0.12;
                ctx.fillStyle = p.col;
                ctx.fillRect(x - dot * 1.6, y - dot * 1.6, dot * 3.2, dot * 3.2);    // soft glow
                ctx.globalAlpha = a;
                ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);                      // bright core
            });
        });
        ctx.globalAlpha = 1;
        if (shows.length) requestAnimationFrame(fwDraw);
        else { fwRunning = false; ctx.clearRect(0, 0, w, h); box.classList.remove("is-showing"); }
    }

    // ---------- placing ----------
    var placeKey = "";
    function place() {
        var sky = document.getElementById("wishSky");
        W = sky.clientWidth; H = sky.clientHeight;
        var v = window.WishDepth && WishDepth.view();
        if (!v) {
            var pic = WishArt.pickBg(W, H);
            var aspect = pic === "bg-tall" ? 1536 / 2752 : 2752 / 1536, screen = W / H, sx = 1, sy = 1;
            if (screen > aspect) sy = aspect / screen; else sx = screen / aspect;
            v = { sx: sx, sy: sy, ox: (1 - sx) / 2, oy: (1 - sy) * 0.8, pic: pic };
        }
        var spot = TUNING.spot[v.pic] || TUNING.spot["bg-wide"];
        var d = spot.d / v.sy * H;
        R = d / 2;
        var gx = (spot.u - v.ox) / v.sx * W, gy = (spot.v - v.oy) / v.sy * H;
        gx = Math.max(R * 1.3, Math.min(W - R * 1.3, gx));          // keep it whole on narrow screens
        gy = Math.max(R * 1.3 + 50, gy);                             // and below the top bar
        // On narrower screens the title block reaches the globe's spot: drop the globe just below it.
        var intro = document.querySelector(".wish-intro");
        if (intro) {
            var ir = intro.getBoundingClientRect(), sr = sky.getBoundingClientRect();
            var textRight = ir.left - sr.left + Math.min(ir.width, 520), textBottom = ir.bottom - sr.top;
            if (gx - R < textRight && gy - R < textBottom) gy = textBottom + R * 1.1;
        }
        var key = [gx, gy, d].map(Math.round).join(",");
        if (key === placeKey) return;
        placeKey = key;
        box.style.left = (gx - R * 1.35).toFixed(1) + "px";
        box.style.top = (gy - R * 1.35).toFixed(1) + "px";
        box.style.width = (R * 2.7).toFixed(1) + "px";
        box.style.height = (R * 2.7).toFixed(1) + "px";
        box.style.setProperty("--r", R.toFixed(1) + "px");
        dpr = Math.min(2, window.devicePixelRatio || 1);
        var size = Math.round(R * 2.7 * dpr);
        canvas.width = canvas.height = size;
        canvas.style.width = canvas.style.height = (R * 2.7).toFixed(1) + "px";
        gl.viewport(0, 0, size, size);
        gl.useProgram(prog);
        gl.uniform1f(uni.radius, 1 / 1.35);
        gl.uniform1f(uni.dpr, dpr * Math.max(0.7, Math.min(1.4, R / 90)));
    }

    function init() {
        box = document.getElementById("wishOrb");
        canvas = document.getElementById("wishOrbCanvas");
        if (!box || !canvas || (!WishArt.has("bg-wide") && !WishArt.has("bg-tall"))) return;
        gl = canvas.getContext("webgl", { alpha: false, antialias: true, premultipliedAlpha: false });
        if (!gl) return;
        var vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(vs, VERT); gl.compileShader(vs);
        gl.shaderSource(fs, FRAG); gl.compileShader(fs);
        prog = gl.createProgram();
        gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        gl.useProgram(prog);
        ["pos", "size", "bright", "kind"].forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(loc[n]); });
        ["yaw", "tilt", "radius", "dpr", "land", "ocean", "flash"].forEach(function (n) { uni[n] = gl.getUniformLocation(prog, n); });
        gl.uniform3fv(uni.land, TUNING.landColor);
        gl.uniform3fv(uni.ocean, TUNING.oceanColor);
        gl.uniform3fv(uni.flash, TUNING.flashColor);
        gl.clearColor(0, 0, 0, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);               // lights add up
        baseBuf = gl.createBuffer();
        hiBuf = gl.createBuffer();
        yaw = -127.8 * Math.PI / 180;               // start facing East Asia, then it spins

        fetch(LAND_URL).then(function (r) { return r.json(); }).then(landMask).catch(function () { return null; })
            .then(function (isLand) {
                var pts = buildPoints(isLand);
                baseCount = pts.length / 6;
                gl.bindBuffer(gl.ARRAY_BUFFER, baseBuf);
                gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
                ready = true;
                box.hidden = false;
                place();
                window.addEventListener("resize", function () { placeKey = ""; place(); });
                setInterval(place, 1000);           // the painting's fit can change (2.5D layer starting up)
                if (window.WishDepth) WishDepth.pin(box);
                last = performance.now();
                requestAnimationFrame(draw);
            });

        // Click: show the visitor's own country (from the time zone / browser language).
        box.addEventListener("click", function () {
            if (window.ullimTrack) ullimTrack("globe_click");
            var mine = window.WishI18n && WishI18n.region();
            if (mine && C[mine]) { ping(mine); return; }
            var codes = Object.keys(glows).filter(function (c) { return C[c]; });
            if (codes.length) ping(codes[Math.floor(Math.random() * codes.length)]);
        });
    }

    function ping(region) {
        region = String(region || "").toUpperCase();
        if (!C[region]) return;
        if (queue.length < 4) queue.push(region);
    }

    function glow(regions) {
        (regions || []).forEach(function (r) {
            r = String(r || "").toUpperCase();
            if (C[r]) glows[r] = Math.min(1, (glows[r] || 0) + 0.25);
        });
    }

    window.WishGlobe = { init: init, ping: ping, glow: glow };
})();
