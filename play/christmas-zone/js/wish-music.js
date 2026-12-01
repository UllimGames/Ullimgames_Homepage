/**
 * Carol player, bottom left: a record (turns only while playing), a speaker (hover: volume slider,
 * click: mute) and the song title (click: list of songs to pick from).
 *
 * Songs live in /play/christmas-zone/audio/ and are listed in audio/playlist.json:
 *   { "tracks": [ { "file": "x.mp3", "title": "…", "artist": "…", "credit": "…" } ] }
 * Missing files are skipped. Only use recordings you may play on a website.
 * Browsers block sound until the visitor clicks, so it starts paused; one click on the record plays.
 * Volume and mute are remembered on this browser.
 */
(function () {
    "use strict";

    var BASE = "/play/christmas-zone/audio/";
    var KEY = "ullim-wish-music";

    var box = document.getElementById("wishMusic");
    if (!box) return;
    var playBtn = document.getElementById("musicPlay");
    var muteBtn = document.getElementById("musicMute");
    var range = document.getElementById("musicVolume");
    var titleBtn = document.getElementById("musicTitleBtn");
    var titleEl = document.getElementById("musicTitle");
    var list = document.getElementById("musicList");
    var tracks = [], index = 0;
    var audio = new Audio();
    audio.preload = "none";

    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
    var volume = typeof saved.volume === "number" ? saved.volume : 0.45;
    var muted = !!saved.muted;
    var stopped = !!saved.stopped;     // the visitor paused the music last time: no autoplay

    function remember() {
        try { localStorage.setItem(KEY, JSON.stringify({ volume: volume, muted: muted, stopped: stopped })); } catch (e) {}
    }

    function applyVolume() {
        audio.volume = volume;
        audio.muted = muted || volume === 0;
        range.value = String(Math.round(volume * 100));
        box.classList.toggle("is-muted", audio.muted);
        muteBtn.setAttribute("aria-pressed", audio.muted ? "true" : "false");
    }

    function label(track) { return track.title + (track.artist ? " — " + track.artist : ""); }

    function show(i) {
        index = (i + tracks.length) % tracks.length;
        var tr = tracks[index];
        audio.src = BASE + encodeURI(tr.file);
        titleEl.textContent = label(tr);
        titleBtn.title = tr.credit ? label(tr) + "\n" + tr.credit : label(tr);
        Array.prototype.forEach.call(list.children, function (li, k) { li.setAttribute("aria-selected", k === index ? "true" : "false"); });
    }

    function play() { audio.play().catch(function () { setPlaying(false); }); }

    function setPlaying(on) {
        box.classList.toggle("is-playing", on);
        playBtn.setAttribute("aria-pressed", on ? "true" : "false");
        playBtn.setAttribute("aria-label", (on ? "Pause: " : "Play: ") + titleEl.textContent);
    }

    function closeList() { list.hidden = true; titleBtn.setAttribute("aria-expanded", "false"); }

    function buildList() {
        list.replaceChildren();
        tracks.forEach(function (tr, k) {
            var li = document.createElement("li");
            li.setAttribute("role", "option");
            li.tabIndex = 0;
            li.textContent = tr.title;
            if (tr.artist) {
                var by = document.createElement("small");
                by.textContent = tr.artist;
                li.append(by);
            }
            var choose = function () { closeList(); show(k); play(); };
            li.addEventListener("click", choose);
            li.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); } });
            list.append(li);
        });
    }

    playBtn.addEventListener("click", function () {
        if (audio.paused) { play(); if (window.ullimTrack) ullimTrack("music_play", { track: tracks[index] && tracks[index].title }); }
        else audio.pause();
        setTimeout(function () { stopped = audio.paused; remember(); }, 300);   // remember "stopped by the visitor"
    });

    // Autoplay: browsers only allow sound after the visitor touches the page, so the music
    // starts with the first click, tap or key anywhere (unless they stopped it last time).
    function autoStart() {
        if (stopped || !tracks.length || !audio.paused) return;
        audio.play().then(function () { off(); }).catch(function () {});
    }
    function onFirst(e) {
        if (playBtn.contains(e.target)) { off(); return; }   // the record button handles itself
        autoStart();
    }
    function off() {
        ["pointerdown", "keydown", "touchstart"].forEach(function (n) { document.removeEventListener(n, onFirst, true); });
    }
    ["pointerdown", "keydown", "touchstart"].forEach(function (n) { document.addEventListener(n, onFirst, true); });
    muteBtn.addEventListener("click", function () {
        if (volume === 0) { volume = 0.45; muted = false; } else muted = !muted;
        applyVolume();
        remember();
    });
    range.addEventListener("input", function () {
        volume = Number(range.value) / 100;
        muted = false;
        applyVolume();
        remember();
    });
    titleBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var open = list.hidden;
        list.hidden = !open;
        titleBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) { var cur = list.querySelector('[aria-selected="true"]'); if (cur) cur.focus(); }
    });
    list.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeList(); titleBtn.focus(); } });
    document.addEventListener("click", function (e) { if (!list.hidden && !list.contains(e.target)) closeList(); });

    audio.addEventListener("play", function () { setPlaying(true); });
    audio.addEventListener("pause", function () { setPlaying(false); });
    audio.addEventListener("ended", function () { show(index + 1); play(); });
    audio.addEventListener("error", function () {
        if (tracks.length > 1 && !audio.paused) { show(index + 1); play(); }
    });

    fetch(BASE + "playlist.json", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : { tracks: [] }; })
        .catch(function () { return { tracks: [] }; })
        .then(function (data) {
            var listed = (data.tracks || []).filter(function (tr) { return tr && tr.file && tr.title; });
            // Keep only the songs whose file is really in the folder.
            return Promise.all(listed.map(function (tr) {
                return fetch(BASE + encodeURI(tr.file), { method: "HEAD" })
                    .then(function (r) { return r.ok ? tr : null; })
                    .catch(function () { return null; });
            }));
        })
        .then(function (found) {
            tracks = (found || []).filter(Boolean);
            if (!tracks.length) return;
            buildList();
            applyVolume();
            show(Math.floor(Math.random() * tracks.length));
            box.hidden = false;
            autoStart();     // works right away if the browser already allows sound on this site
        });
})();
