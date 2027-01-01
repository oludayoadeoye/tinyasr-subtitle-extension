// EN <-> ET translation, in priority order:
//  1. Chrome built-in Translator API (on-device, if available)
//  2. Background service worker -> free APIs (MyMemory, LibreTranslate
//     public instances, Google GTX endpoint). Background fetch avoids
//     page CSP / CORS blocking that content-script fetch hits.
//  3. Tiny offline dictionary (last resort, demo words only)
// Results are cached in-memory here and in the background worker.
(function () {
  const DICT_EN_ET = {
    hello: "tere", thank: "aitäh", thanks: "aitäh", yes: "jah", no: "ei",
    welcome: "tere tulemast", today: "täna", tomorrow: "homme",
    good: "hea", morning: "hommik", night: "öö", please: "palun",
    people: "inimesed", world: "maailm", time: "aeg", learn: "õppima",
    language: "keel", english: "inglise keel", estonian: "eesti keel",
    you: "sina", i: "mina", we: "meie", and: "ja", is: "on", to: "juurde",
    somebody: "keegi", must: "peab", have: "olema", stolen: "varastanud",
    crown: "krooni", jewels: "juveelid", the: "", real: "reaalajas",
    speech: "kõne", recognition: "tuvastamine", test: "test", this: "see",
    of: "", in: "", a: "", an: "", hello: "tere", tallinn: "Tallinnasse"
  };
  const DICT_ET_EN = Object.fromEntries(
    Object.entries(DICT_EN_ET).filter(([, v]) => v).map(([k, v]) => [v, k])
  );
  const cache = new Map();
  const inflight = new Map();
  let chromeTranslatorCache = {};

  async function chromeTranslator(text, from, to) {
    const T = self.Translator || (self.translation && self.translation.createTranslator);
    if (!T) return null;
    try {
      const key = from + ">" + to;
      if (!chromeTranslatorCache[key]) {
        if (self.Translator) {
          const availability = await self.Translator.availability({ sourceLanguage: from, targetLanguage: to });
          if (availability === "unavailable") return null;
          chromeTranslatorCache[key] = await self.Translator.create({ sourceLanguage: from, targetLanguage: to });
        } else {
          chromeTranslatorCache[key] = await self.translation.createTranslator({ sourceLanguage: from, targetLanguage: to });
        }
      }
      const out = await chromeTranslatorCache[key].translate(text);
      return out && out.trim() && out.trim().toLowerCase() !== text.trim().toLowerCase() ? out : null;
    } catch { return null; }
  }

  function backgroundTranslate(text, from, to) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: "TRANSLATE", text, from, to }, (resp) => {
          if (chrome.runtime.lastError || !resp || !resp.text) resolve(null);
          else resolve(resp.text);
        });
      } catch { resolve(null); }
      setTimeout(() => resolve(null), 12000);
    });
  }


  // Direct fetch from content script: works where page CSP/CORS allow
  // (Google GTX + MyMemory send CORS *). Needed when background SW fetch
  // is unavailable (e.g. proxy-only VM egress bypassed by service workers).
  async function directTranslate(text, from, to) {
    const clean = (t) => {
      if (!t) return null;
      const x = String(t).replace(/\s+/g, " ").trim();
      return x && x.toLowerCase() !== text.trim().toLowerCase() &&
        !/MYMEMORY WARNING/i.test(x) ? x : null;
    };
    try {
      const r = await fetch("https://api.mymemory.translated.net/get?q=" +
        encodeURIComponent(text.slice(0, 480)) + "&langpair=" + encodeURIComponent(from + "|" + to));
      if (r.ok) { const j = await r.json(); const o = String(j.responseStatus) === "200" && clean(j.responseData && j.responseData.translatedText); if (o) return o; }
    } catch {}
    try {
      const r = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=" +
        from + "&tl=" + to + "&dt=t&q=" + encodeURIComponent(text));
      if (r.ok) { const j = await r.json(); const o = clean(Array.isArray(j) && Array.isArray(j[0]) ? j[0].map(s => (s && s[0]) || "").join("") : null); if (o) return o; }
    } catch {}
    return null;
  }

  function dictTranslate(text, from) {
    const dict = from === "en" ? DICT_EN_ET : DICT_ET_EN;
    return text.split(/(\s+)/).map(w => {
      const clean = w.toLowerCase().replace(/[^a-zõäöüšž']/gi, "");
      return dict[clean] !== undefined ? dict[clean] : w;
    }).join("").replace(/\s+/g, " ").trim();
  }

  async function translate(text, from, to) {
    if (!text || from === to) return text;
    const key = `${from}>${to}:${text}`;
    if (cache.has(key)) return cache.get(key);
    if (inflight.has(key)) return inflight.get(key);
    const job = (async () => {
      let out = await chromeTranslator(text, from, to);
      if (!out) out = await directTranslate(text, from, to);
      if (!out) out = await backgroundTranslate(text, from, to);
      if (!out || out.trim().toLowerCase() === text.trim().toLowerCase()) {
        const d = dictTranslate(text, from);
        // Only use dictionary if it actually changed something; otherwise
        // prefix honestly so ET line is never just yellow English.
        out = (d && d.toLowerCase() !== text.toLowerCase()) ? d : ((to === "et" ? "[ET tõlge pole saadaval] " : "[EN translation unavailable] ") + text);
      }
      if (cache.size > 500) cache.clear();
      cache.set(key, out);
      inflight.delete(key);
      return out;
    })();
    inflight.set(key, job);
    return job;
  }

  self.TinyTranslator = { translate };
})();
