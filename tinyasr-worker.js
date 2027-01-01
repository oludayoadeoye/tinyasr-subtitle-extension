// TinyASR WASM integration stub (Web Worker).
// Drop the real build in wasm/ + a language pack in models/, then implement
// init() below. Interface is final: PCM16 16kHz chunks in, transcripts out.
//
// Expected real assets (Apache-2.0, build from github.com/dkaraush/tinyasr,
// NOT crates.io which is still GPL-3.0):
//   wasm/tinyasr.js + wasm/tinyasr_bg.wasm   (wasm-pack / cargo WASM build)
//   models/en-*.bin  models/et-*.bin         (30-38 MiB per pack; too big for
//                                             Chrome Web Store / Pages file
//                                             limits -> fetch from R2/HF CDN
//                                             and cache in OPFS/Cache Storage)
let ready = false;
let lang = "en";

async function init(requestedLang, wasmUrl) {
  lang = requestedLang || "en";
  try {
    // TODO(real): const wasm = await import("./wasm/tinyasr.js");
    // TODO(real): await wasm.default(); model = await loadPack(lang);
    // Until assets exist this throws and we report stub mode honestly.
    // wasmUrl is passed in because this worker runs from a Blob URL
    // (page CSP blocks direct chrome-extension:// workers on YouTube).
    const res = await fetch(wasmUrl || new URL("./wasm/tinyasr_bg.wasm", self.location.href), { method: "HEAD" });
    if (!res.ok) throw new Error("wasm not bundled");
    ready = true;
  } catch (e) {
    ready = false;
    self.postMessage({ type: "status", ready: false, mode: "stub",
      message: "TinyASR WASM/model not bundled yet — using caption/WebSpeech fallback." });
    return;
  }
  self.postMessage({ type: "status", ready: true, mode: "tinyasr", lang });
}

self.onmessage = (e) => {
  const m = e.data || {};
  if (m.type === "init") init(m.lang, m.wasmUrl);
  if (m.type === "pcm") {
    if (!ready) return; // stub: never fabricate a transcript
    // TODO(real): feed m.pcm (Int16Array, 16kHz mono) to streaming decoder,
    // post {type:"partial"|"final", text, lang} as results arrive.
  }
  if (m.type === "setLang") init(m.lang);
};
