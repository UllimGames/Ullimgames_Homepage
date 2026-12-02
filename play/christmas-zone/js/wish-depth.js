/**
 * 2.5D background: the painted market moves like a real space when the mouse moves (or, on phones, drifts slowly).
 * Uses the depth map (white = near, black = far): near pixels shift more than far ones.
 * Draws with WebGL into #sceneDepth. If WebGL or the paintings are missing, the plain CSS background stays.
 *
 * Santa's sleigh is drawn INSIDE the painting at a set depth, so roofs, houses and light strings that are
 * nearer than him hide him (he flies between the back rows of houses), with distance haze to match the painting.
 *
 * WishDepth.init()            call after WishArt is ready
 * WishDepth.setPointer(x, y)  -1..1, from wish-scene.js (already smoothed)
 * WishDepth.pin(el, follow)   keeps an object standing on the painted ground: every frame it gets
 *                             --gx/--gy (px) = how far the ground under its base moved.
 *                             `follow` = another element whose base is used (e.g. the glow uses the tree).
 * WishDepth.santa(state)      state = { p: 0..1 flight progress, dir: 1 right / -1 left } or null to hide.
 *                             Returns Santa's box on screen { x, y, w, h } (for the click button), or null when
 *                             the 2.5D layer is not running (then wish-scene.js flies the plain picture instead).
 * WishDepth.hiddenAt(x, y)    true when Santa would be behind the painting at this screen point.
 * WishDepth.view()            how the painting is fitted on screen (for placing things on painted spots).
 */
(function () {
    "use strict";

    var TUNING = {
        strength: 0.018,     // how far near things move, as a share of the picture width
        vertical: 0.45,      // vertical movement relative to horizontal
        idleDrift: 0.35,     // phones / no mouse: slow automatic sway (0 = off)
        focus: 0.35,         // depth that stays still (0 = far sky still, 1 = foreground still)
        // Santa's flight, in picture coordinates (0..1 across the painting, 0 = top).
        // He flies high in the open night sky, above the roofs and the middle light string, so almost nothing
        // overlaps him; only the tall side houses hide him as he arrives and leaves.
        // The sleigh is painted at an angle, heading right and slightly away, so it climbs and shrinks a little.
        santa: {
            "bg-wide": { from: [-0.08, 0.27], to: [1.08, 0.2], dip: 0.03, bob: 0.01, size: [0.11, 0.085], depth: [0.27, 0.22] },
            "bg-tall": { from: [-0.15, 0.3], to: [1.15, 0.24], dip: 0.02, bob: 0.008, size: [0.28, 0.22], depth: [0.27, 0.22] }
        },
        haze: [0.1, 0.22],   // how much evening fog colours Santa (near → far)
        fog: [0.16, 0.24, 0.42],
        soft: 0.15           // a touch of blur so he sits in the painting (0 = razor sharp; 0.7 was too blurry)
    };

    var canvas, gl, bg = { uni: {} }, sp = { uni: {} };
    var texColor, texDepth, texSanta = null, imgW = 1, imgH = 1, santaAspect = 0.63, picName = "bg-wide";
    var px = 0, py = 0, hasMouse = false, ready = false, start = performance.now();
    var depthData = null, depthW = 0, depthH = 0;      // CPU copy of the depth map, to know how far the ground moves
    var scaleX = 1, scaleY = 1, offX = 0, offY = 0, shiftX = 0, shiftY = 0;
    var pins = [];
    var santaState = null;

    var VERT = "attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(p, 0.0, 1.0); }";
    var FRAG = [
        "precision mediump float;",
        "varying vec2 v;",
        "uniform sampler2D color; uniform sampler2D depth;",
        "uniform vec2 scale; uniform vec2 offset; uniform vec2 shift; uniform float focus;",
        "void main(){",
        "  vec2 uv = v * scale + offset;",                         // cover-fit the picture
        "  float d = texture2D(depth, uv).r;",
        "  vec2 s = shift * (d - focus);",
        "  float d2 = texture2D(depth, uv + s).r;",                // second look-up softens edge tearing
        "  vec2 uv2 = uv + shift * (d2 - focus);",
        "  gl_FragColor = texture2D(color, clamp(uv2, 0.001, 0.999));",
        "}"
    ].join("\n");

    // Santa: a quad placed in picture coordinates. Each pixel compares its own depth with the painting's
    // depth at the same spot; where the painting is nearer, Santa is hidden.
    var SPRITE_VERT = [
        "attribute vec2 p;",
        "uniform vec4 rect; uniform vec2 scale; uniform vec2 offset; uniform vec2 move;",
        "varying vec2 t; varying vec2 pic;",
        "void main(){",
        "  t = p;",
        "  vec2 uv = rect.xy + p * rect.zw + move;",
        "  vec2 v = (uv - offset) / scale;",
        "  pic = uv;",                                          // the painting position under this screen pixel
        "  gl_Position = vec4(v.x * 2.0 - 1.0, 1.0 - v.y * 2.0, 0.0, 1.0);",
        "}"
    ].join("\n");
    var SPRITE_FRAG = [
        "precision mediump float;",
        "varying vec2 t; varying vec2 pic;",
        "uniform sampler2D sprite; uniform sampler2D depth;",
        "uniform vec2 shift;",
        "uniform float focus; uniform float sd; uniform float flip; uniform float haze; uniform float soft; uniform vec3 fog;",
        "void main(){",
        "  vec2 st = vec2(flip > 0.5 ? 1.0 - t.x : t.x, t.y);",
        "  vec4 c = texture2D(sprite, st, soft);",                  // premultiplied; mip bias = softness
        // The painting has its own sparkle tail at the lower left; fade it out before the picture's edge cuts it,
        // the golden dust from wish-scene.js carries on from there.
        "  c *= mix(1.0, smoothstep(0.02, 0.17, st.x), smoothstep(0.55, 0.65, st.y));",
        "  vec2 uv = pic;",
        "  float d = texture2D(depth, uv).r;",
        "  float d2 = texture2D(depth, uv + shift * (d - focus)).r;",
        "  float shown = texture2D(depth, uv + shift * (d2 - focus)).r;",
        "  float hide = smoothstep(sd + 0.01, sd + 0.04, shown);",
        "  vec3 rgb = mix(c.rgb, fog * c.a, haze) * 0.92;",
        "  gl_FragColor = vec4(rgb, c.a) * (1.0 - hide);",
        "}"
    ].join("\n");

    function compile(type, src) {
        var s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }

    function program(vsrc, fsrc, names) {
        var vs = compile(gl.VERTEX_SHADER, vsrc), fs = compile(gl.FRAGMENT_SHADER, fsrc);
        if (!vs || !fs) return null;
        var p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
        var out = { prog: p, uni: {}, loc: gl.getAttribLocation(p, "p") };
        names.forEach(function (n) { out.uni[n] = gl.getUniformLocation(p, n); });
        return out;
    }

    function texture(img, unit) {
        var t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        return t;
    }

    // The sleigh is shrunk on screen; mipmaps keep it smooth (no glittering edges). WebGL 1 needs a
    // power-of-two size for mipmaps, so it is redrawn onto a 512×512 canvas first.
    function spriteTexture(img, unit) {
        var c = document.createElement("canvas");
        c.width = c.height = 512;
        c.getContext("2d").drawImage(img, 0, 0, 512, 512);
        var t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }

    function load(src) {
        return new Promise(function (resolve, reject) {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = reject;
            img.src = src;
        });
    }

    var lastW = 0, lastH = 0, lastDpr = 0;

    // The canvas may have the wrong size when first measured (page still laying out, window restored, zoom...).
    // Measuring every frame is cheap, and keeps the picture from being drawn stretched.
    function fitIfNeeded() {
        var w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(1.5, window.devicePixelRatio || 1);
        if (w > 0 && h > 0 && (w !== lastW || h !== lastH || dpr !== lastDpr)) resize();
    }

    function resize() {
        if (!ready) return;
        var dpr = Math.min(1.5, window.devicePixelRatio || 1);
        var w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
        lastW = canvas.clientWidth; lastH = canvas.clientHeight; lastDpr = dpr;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
        // Cover: show the middle part of the picture that fills the screen, with a small margin for movement.
        var margin = 1 - TUNING.strength * 2.2;
        var screen = w / h, pic = imgW / imgH;
        var sx = 1, sy = 1;
        if (screen > pic) sy = pic / screen; else sx = screen / pic;
        sx *= margin; sy *= margin;
        // Keep mostly the bottom (the square where cards land), but on very wide screens keep some sky too.
        scaleX = sx; scaleY = sy; offX = (1 - sx) / 2; offY = (1 - sy) * 0.8;
        pins.forEach(function (p) { p.base = null; });   // re-measure where each object stands
    }

    function depthAt(u, v) {
        if (!depthData) return TUNING.focus;
        var x = Math.max(0, Math.min(depthW - 1, Math.round(u * (depthW - 1))));
        var y = Math.max(0, Math.min(depthH - 1, Math.round(v * (depthH - 1))));
        return depthData[(y * depthW + x) * 4] / 255;
    }

    // Same maths as the shader: the picture at depth d slides by -shift * (d - focus).
    function moveGround() {
        var w = lastW || window.innerWidth, h = lastH || window.innerHeight;
        pins.forEach(function (p) {
            var now = performance.now();
            if (!p.base || now - p.at > 1000) {     // re-measure now and then (pictures load, layout changes)
                p.at = now;
                var src = p.follow || p.el;
                var r = src.getBoundingClientRect(), c = canvas.getBoundingClientRect();
                var done = src.__ground || { x: 0, y: 0 };
                p.base = { x: (r.left + r.width / 2 - done.x - c.left) / w, y: (r.bottom - done.y - c.top) / h };
            }
            var u = p.base.x * scaleX + offX, v = p.base.y * scaleY + offY;
            var k = depthAt(u, Math.max(0, v - 0.01)) - TUNING.focus;
            var gx = -shiftX * k / scaleX * w, gy = -shiftY * k / scaleY * h;
            var old = p.el.__ground || { x: 99, y: 99 };
            if (Math.abs(old.x - gx) > 0.05 || Math.abs(old.y - gy) > 0.05) {
                p.el.__ground = { x: gx, y: gy };
                p.el.style.setProperty("--gx", gx.toFixed(2) + "px");
                p.el.style.setProperty("--gy", gy.toFixed(2) + "px");
            }
        });
    }

    // ---------- Santa ----------
    function lerp(a, b, t) { return a + (b - a) * t; }

    // Where Santa is in the painting at flight progress p: { u, v (top-left), w, h, depth, haze }.
    function santaInPicture(state) {
        var path = TUNING.santa[picName] || TUNING.santa["bg-wide"];
        var p = Math.max(0, Math.min(1, state.p));
        var a = state.dir > 0 ? path.from : [1 - path.from[0], path.from[1]];
        var b = state.dir > 0 ? path.to : [1 - path.to[0], path.to[1]];
        var w = lerp(path.size[0], path.size[1], p);
        var h = w * santaAspect * imgW / imgH;
        var cu = lerp(a[0], b[0], p);
        var cv = lerp(a[1], b[1], p) + Math.sin(p * Math.PI) * path.dip + Math.sin(p * Math.PI * 4) * path.bob;
        return {
            u: cu - w / 2, v: cv - h / 2, w: w, h: h,
            depth: lerp(path.depth[0], path.depth[1], p),
            haze: lerp(TUNING.haze[0], TUNING.haze[1], p)
        };
    }

    function santaOnScreen(s) {
        var w = lastW || window.innerWidth, h = lastH || window.innerHeight;
        var mu = -shiftX * (s.depth - TUNING.focus), mv = -shiftY * (s.depth - TUNING.focus);
        return {
            x: (s.u + mu - offX) / scaleX * w,
            y: (s.v + mv - offY) / scaleY * h,
            w: s.w / scaleX * w,
            h: s.h / scaleY * h,
            move: [mu, mv]
        };
    }

    function drawSanta() {
        if (!santaState || !texSanta) return;
        var s = santaInPicture(santaState), box = santaOnScreen(s);
        gl.useProgram(sp.prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, sp.buf);
        gl.enableVertexAttribArray(sp.loc);
        gl.vertexAttribPointer(sp.loc, 2, gl.FLOAT, false, 0, 0);
        gl.uniform4f(sp.uni.rect, s.u, s.v, s.w, s.h);
        gl.uniform2f(sp.uni.move, box.move[0], box.move[1]);
        gl.uniform2f(sp.uni.scale, scaleX, scaleY);
        gl.uniform2f(sp.uni.offset, offX, offY);
        gl.uniform2f(sp.uni.shift, shiftX, shiftY);
        gl.uniform1f(sp.uni.focus, TUNING.focus);
        gl.uniform1f(sp.uni.sd, s.depth);
        gl.uniform1f(sp.uni.flip, santaState.dir < 0 ? 1 : 0);
        gl.uniform1f(sp.uni.haze, s.haze);
        gl.uniform1f(sp.uni.soft, TUNING.soft);
        gl.uniform3f(sp.uni.fog, TUNING.fog[0], TUNING.fog[1], TUNING.fog[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function draw(t) {
        if (!ready) return;
        fitIfNeeded();
        var x = px, y = py;
        if (!hasMouse && TUNING.idleDrift) {
            var s = (t - start) / 1000;
            x = Math.sin(s * 0.25) * TUNING.idleDrift;
            y = Math.sin(s * 0.17 + 1) * TUNING.idleDrift * 0.5;
        }
        shiftX = -x * TUNING.strength;
        shiftY = -y * TUNING.strength * TUNING.vertical;
        moveGround();

        gl.useProgram(bg.prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, bg.buf);
        gl.enableVertexAttribArray(bg.loc);
        gl.vertexAttribPointer(bg.loc, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(bg.uni.scale, scaleX, scaleY);
        gl.uniform2f(bg.uni.offset, offX, offY);
        gl.uniform2f(bg.uni.shift, shiftX, shiftY);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        drawSanta();
        requestAnimationFrame(draw);
    }

    function init() {
        if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        canvas = document.getElementById("sceneDepth");
        if (!canvas || !window.WishArt) return;
        picName = WishArt.pickBg(window.innerWidth, window.innerHeight);
        // Turning the phone or unfolding a foldable can need the other painting: reload once it settles.
        var switchTimer = null;
        window.addEventListener("resize", function () {
            clearTimeout(switchTimer);
            switchTimer = setTimeout(function () {
                if (WishArt.pickBg(window.innerWidth, window.innerHeight) !== picName && !document.querySelector("dialog[open]")) location.reload();
            }, 700);
        });
        if (!WishArt.has(picName) || !WishArt.has(picName + "-depth")) return;
        gl = canvas.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: true });
        if (!gl) return;
        bg = program(VERT, FRAG, ["color", "depth", "scale", "offset", "shift", "focus"]);
        sp = program(SPRITE_VERT, SPRITE_FRAG,
            ["sprite", "depth", "rect", "move", "scale", "offset", "shift", "focus", "sd", "flip", "haze", "soft", "fog"]);
        if (!bg) return;

        var wanted = [load(WishArt.url(picName)), load(WishArt.url(picName + "-depth"))];
        if (sp && WishArt.has("sleigh")) wanted.push(load(WishArt.url("sleigh")).catch(function () { return null; }));
        Promise.all(wanted).then(function (imgs) {
            imgW = imgs[0].naturalWidth;
            imgH = imgs[0].naturalHeight;
            bg.buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, bg.buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            texColor = texture(imgs[0], 0);
            texDepth = texture(imgs[1], 1);
            gl.useProgram(bg.prog);
            gl.uniform1i(bg.uni.color, 0);
            gl.uniform1i(bg.uni.depth, 1);
            gl.uniform1f(bg.uni.focus, TUNING.focus);
            if (imgs[2]) {
                texSanta = spriteTexture(imgs[2], 2);
                santaAspect = imgs[2].naturalHeight / imgs[2].naturalWidth;
                sp.buf = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, sp.buf);
                gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
                gl.useProgram(sp.prog);
                gl.uniform1i(sp.uni.sprite, 2);
                gl.uniform1i(sp.uni.depth, 1);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            }
            try {
                var small = document.createElement("canvas");
                depthW = small.width = 320;
                depthH = small.height = Math.round(320 * imgs[1].naturalHeight / imgs[1].naturalWidth);
                var cx = small.getContext("2d");
                cx.drawImage(imgs[1], 0, 0, depthW, depthH);
                depthData = cx.getImageData(0, 0, depthW, depthH).data;
            } catch (e) { depthData = null; }
            ready = true;
            document.documentElement.classList.add("has-depth");   // show the canvas first, then measure it
            if (texSanta) document.documentElement.classList.add("has-depth-santa");
            resize();
            window.addEventListener("resize", resize);
            requestAnimationFrame(draw);
        }).catch(function () {});
    }

    window.WishDepth = {
        init: init,
        pin: function (el, follow) { if (el) pins.push({ el: el, follow: follow || null, base: null, at: 0 }); },
        setPointer: function (x, y, fromMouse) {
            px = x; py = y;
            if (fromMouse) hasMouse = true;
        },
        // How the painting is fitted on screen: picture point (u, v) is at screen ((u - ox) / sx * W, (v - oy) / sy * H).
        view: function () {
            return ready ? { sx: scaleX, sy: scaleY, ox: offX, oy: offY, pic: picName } : null;
        },
        santa: function (state) {
            santaState = state;
            if (!state || !ready || !texSanta) return null;
            var box = santaOnScreen(santaInPicture(state));
            return { x: box.x, y: box.y, w: box.w, h: box.h };
        },
        hiddenAt: function (x, y) {
            if (!santaState || !ready) return false;
            var w = lastW || window.innerWidth, h = lastH || window.innerHeight;
            var s = santaInPicture(santaState);
            return depthAt(x / w * scaleX + offX, y / h * scaleY + offY) > s.depth + 0.02;
        }
    };
})();
