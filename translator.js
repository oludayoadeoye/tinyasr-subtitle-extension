// EN <-> ET translation: Chrome built-in Translator API if present,
// else a tiny offline dictionary for demo words (clearly a stub).
// Production: plug LibreTranslate / DeepL / on-device model into translate().
(function () {
  const DICT_EN_ET = {
    hello: "tere", thank: "aitäh", thanks: "aitäh", yes: "jah", no: "ei",
    welcome: "tere tulemast", today: "täna", tomorrow: "homme",
    good: "hea", morning: "hommik", night: "öö", please: "palun",
    people: "inimesed", world: "maailm", time: "aeg", learn: "õppima",
    language: "keel", english: "inglise keel", estonian: "eesti keel",
    you: "sina", i: "mina", we: "meie", and: "ja", is: "on", to: "juurde"
  };
  const DICT_ET_EN = Object.fromEntries(
    Object.entries(DICT_EN_ET).map(([k, v]) => [v, k])
  );
  const cache = new Map();

  async function chromeTranslator(text, from, to) {
    // Chrome 138+ built-in Translator API (origin-trial / flag dependent).
    const T = self.Translator || (self.translation && self.translation.createTranslator);
    if (!T) return null;
    try {
      const availability = self.Translator
        ? await self.Translator.availability({ sourceLanguage: from, targetLanguage: to })
        : "available";
      if (availability === "unavailable") return null;
      const tr = self.Translator
        ? await self.Translator.create({ sourceLanguage: from, targetLanguage: to })
        : await self.translation.createTranslator({ sourceLanguage: from, targetLanguage: to });
      return await tr.translate(text);
    } catch { return null; }
  }

  function dictTranslate(text, from) {
    const dict = from === "en" ? DICT_EN_ET : DICT_ET_EN;
    return text.split(/(\s+)/).map(w => dict[w.toLowerCase()] || w).join("");
  }

  async function translate(text, from, to) {
    if (!text || from === to) return text;
    const key = `${from}>${to}:${text}`;
    if (cache.has(key)) return cache.get(key);
    const real = await chromeTranslator(text, from, to);
    const out = real || dictTranslate(text, from);
    if (cache.size > 500) cache.clear();
    cache.set(key, out);
    return out;
  }

  self.TinyTranslator = { translate };
})();
