/**
 * Builds a wish card: background paper + picture + handwritten wish + wax seal.
 * Sizes: "tag" (falling in the sky), "preview" (while writing), "large" (reading).
 * Uses paintings from WishArt when they exist, otherwise drawn fallbacks.
 */
(function () {
    "use strict";

    function pick(list, i) { return list[i] || list[0]; }

    // Country flag from the flag-icons set (MIT licence) on the jsDelivr CDN.
    // If the picture can't load, the two-letter code (KR, JP …) is shown instead.
    var FLAG_URL = "https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/";

    function flag(code) {
        var img = document.createElement("img");
        img.className = "wcard-flag";
        img.src = FLAG_URL + code.toLowerCase() + ".svg";
        img.alt = code;
        img.title = code;
        img.loading = "lazy";
        img.decoding = "async";
        img.draggable = false;
        img.onerror = function () {
            var text = document.createElement("span");
            text.className = "wcard-region";
            text.textContent = code;
            img.replaceWith(text);
        };
        return img;
    }

    function picture(index) {
        var wrap = document.createElement("span");
        wrap.className = "wcard-art";
        wrap.setAttribute("aria-hidden", "true");
        var name = "art-" + index;
        if (WishArt.has(name)) {
            var img = document.createElement("img");
            img.src = WishArt.url(name);
            img.alt = "";
            img.decoding = "async";
            img.draggable = false;
            wrap.append(img);
        } else {
            wrap.classList.add("is-fallback");
            wrap.textContent = pick(WishArt.ARTS, index).fallback;
        }
        return wrap;
    }

    function seal(index) {
        var s = document.createElement("span");
        var info = pick(WishArt.SEALS, index);
        s.className = "wcard-seal wseal--" + info.id;
        s.setAttribute("aria-hidden", "true");
        var name = "seal-" + index;
        if (WishArt.has(name)) {
            s.style.backgroundImage = "url('" + WishArt.url(name) + "')";
            s.classList.add("has-img");
        } else {
            s.textContent = info.symbol;
        }
        return s;
    }

    // Opened card only: a small toggle at the bottom right, "Translate" ⇄ "Original",
    // shown when the wish is written in another language than the page.
    function translateButton(wish, textEl, row) {
        if (!window.WishTranslate || !window.WishI18n) return;
        var from = WishTranslate.guess(wish.text, wish.lang), to = WishI18n.lang;
        if (!wish.text || from === to) return;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "wcard-translate";
        var shown = "original";
        var label = function (key) {
            btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h8M8 3v2m2.5 0C9.7 9.4 7.3 12.3 4 14m2.2-5.2c1.3 2 3 3.6 5 4.6M13 21l4-10 4 10m-6.8-3h5.6"/></svg><span></span>';
            btn.querySelector("span").textContent = WishI18n.t(key);
        };
        label("translate");
        btn.addEventListener("click", function () {
            if (shown === "translated") {
                textEl.textContent = wish.text;
                textEl.lang = from;
                shown = "original";
                label("translate");
                return;
            }
            btn.disabled = true;
            label("translating");
            WishTranslate.translate(wish.text, from, to).then(function (out) {
                textEl.textContent = out;
                textEl.lang = to;
                shown = "translated";
                label("original");
            }).catch(function () {
                label("translateFail");
                setTimeout(function () { label("translate"); }, 2200);
            }).then(function () { btn.disabled = false; });
        });
        row.append(btn);
    }

    function build(wish, size) {
        var paperIndex = wish.paper | 0;
        var paper = pick(WishArt.PAPERS, paperIndex);
        var card = document.createElement("div");
        card.className = "wcard wcard--" + (size || "tag") + " wpaper--" + paper.id + " ink-" + paper.ink;
        if (WishArt.has("paper-" + paperIndex)) {
            card.style.backgroundImage = "url('" + WishArt.url("paper-" + paperIndex) + "')";
            card.classList.add("has-paper");
        }

        var frame = document.createElement("span");
        frame.className = "wcard-frame";
        frame.setAttribute("aria-hidden", "true");

        var note = document.createElement("div");
        note.className = "wcard-note";

        var text = document.createElement("p");
        text.className = "wcard-text";
        text.textContent = wish.text || "";
        if (wish.lang) text.lang = wish.lang === "zh" ? "zh-Hans" : wish.lang;

        var from = document.createElement("p");
        from.className = "wcard-from";
        var who = document.createElement("span");
        who.textContent = wish.name || (window.WishI18n ? WishI18n.t("anonymous") : "Anonymous");
        from.append(who);
        if (/^[A-Z]{2}$/.test(wish.region || "")) from.append(flag(wish.region));
        if (size === "large") translateButton(wish, text, from);
        note.append(text, from);

        card.append(frame, picture(wish.art | 0), note, seal(wish.seal | 0));
        return card;
    }

    function update(card, wish) {
        var size = (card.className.match(/wcard--(tag|preview|large)/) || [])[1] || "preview";
        var fresh = build(wish, size);
        card.className = fresh.className + (card.classList.contains("is-placeholder") ? " is-placeholder" : "");
        card.style.backgroundImage = fresh.style.backgroundImage;
        card.replaceChildren.apply(card, Array.from(fresh.childNodes));
    }

    // Small swatch used in the pickers.
    function swatch(kind, index) {
        var el = document.createElement("span");
        el.className = "pick-face pick-face--" + kind;
        el.setAttribute("aria-hidden", "true");
        if (kind === "art") {
            el.append(picture(index));
        } else if (kind === "paper") {
            var p = pick(WishArt.PAPERS, index);
            el.classList.add("wpaper--" + p.id);
            if (WishArt.has("paper-" + index)) el.style.backgroundImage = "url('" + WishArt.url("paper-" + index) + "')";
        } else {
            el.append(seal(index));
        }
        return el;
    }

    window.WishCard = { build: build, update: update, swatch: swatch };
})();
