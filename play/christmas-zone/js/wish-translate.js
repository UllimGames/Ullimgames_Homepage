/**
 * Translating a wish into the reader's language (the toggle button on an opened card).
 *
 * 1. Chrome's built-in translator (Translator API, runs on the device, free, nothing leaves the browser).
 * 2. Otherwise the free MyMemory service (api.mymemory.translated.net, about 5,000 characters a day per visitor).
 *    Only the wish text itself is sent; wishes are public anyway.
 *
 * WishTranslate.guess(text, hint)        language of a text: from its script (Hangul → ko …), else the hint
 * WishTranslate.translate(text, from, to) → Promise<string>
 */
(function () {
    "use strict";

    var cache = {};
    var MYMEMORY = "https://api.mymemory.translated.net/get";

    function guess(text, hint) {
        text = text || "";
        if (/[가-힣]/.test(text)) return "ko";
        if (/[぀-ヿ]/.test(text)) return "ja";
        if (/[一-鿿]/.test(text)) return "zh";
        return hint || "en";
    }

    function builtIn(text, from, to) {
        if (!("Translator" in self)) return Promise.reject(new Error("no built-in translator"));
        var pair = { sourceLanguage: from, targetLanguage: to };
        // Only when the language pack is already on the device: downloading one can take minutes.
        var work = self.Translator.availability(pair).then(function (state) {
            if (state !== "available") throw new Error("pair not ready");
            return self.Translator.create(pair);
        }).then(function (t) { return t.translate(text); });
        var timeout = new Promise(function (_, reject) { setTimeout(function () { reject(new Error("too slow")); }, 3000); });
        return Promise.race([work, timeout]);
    }

    function myMemory(text, from, to) {
        var code = function (l) { return l === "zh" ? "zh-CN" : l; };
        var url = MYMEMORY + "?q=" + encodeURIComponent(text) + "&langpair=" + code(from) + "|" + code(to);
        return fetch(url).then(function (r) { return r.json(); }).then(function (d) {
            var out = d && d.responseData && d.responseData.translatedText;
            if (!out || d.responseStatus !== 200 || /MYMEMORY WARNING/i.test(out)) throw new Error("no translation");
            var box = document.createElement("textarea");   // the service returns HTML entities (&#39; …)
            box.innerHTML = out;
            return box.value;
        });
    }

    function translate(text, from, to) {
        var key = from + ">" + to + ":" + text;
        if (cache[key]) return Promise.resolve(cache[key]);
        return builtIn(text, from, to)
            .catch(function () { return myMemory(text, from, to); })
            .then(function (out) { cache[key] = out; return out; });
    }

    window.WishTranslate = { guess: guess, translate: translate };
})();
