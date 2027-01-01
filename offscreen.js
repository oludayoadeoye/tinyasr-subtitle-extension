// Real TinyASR (Rust -> WebAssembly) engine in an offscreen extension
// document: extension CSP (wasm-unsafe-eval), so page CSP (YouTube) cannot
// block it. Models are fetched on first use from Hugging Face
// (TelegramMessenger/TinyASR, Apache-2.0) and cached in Cache Storage:
//   en -> en-ru-uk.tzf.gz, et -> hu-fi-et.tzf.gz, plus silero_vad.onnx.gz
// Audio in: mono 16 kHz PCM16 chunks via runtime messages from content.js
// (video.captureStream). Events out: committed+partial text to the tab.
const MODEL_FILES = { en: "en-ru-uk.tzf.gz", et: "hu-fi-et.tzf.gz", vad: "silero_vad.onnx.gz" };
const DEFAULT_MODEL_BASE = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/";
// Self-hosting / tests: chrome.storage.local.tinyasrModelBase overrides base URL.
let modelBaseOverride = null; // set via OFFSCREEN_INIT (offscreen docs have no chrome.storage)
async function modelUrl(key) {
  const base = modelBaseOverride || DEFAULT_MODEL_BASE;
  return base.replace(/\/?$/, "/") + MODEL_FILES[key];
}
let x = null, MEM = null;
const models = {}; // lang -> tinyasr_models ptr
let session = 0, sessionLang = null, sessionTab = null;
let committed = "", partial = "";
const mem = () => new Uint8Array(MEM.buffer);
function str(p) { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
function setStatus(t) { const el = document.getElementById("status"); if (el) el.textContent = t; }
function emit(text, tabId) {
  const el = document.getElementById("transcript"); if (el) el.textContent = text;
  if (tabId != null) chrome.runtime.sendMessage({ type: "TINYASR_EVENT", tabId, text }).catch(() => {});
}
function statusOut(message, tabId, ready) {
  setStatus(message);
  if (tabId != null) chrome.runtime.sendMessage({ type: "TINYASR_STATUS", tabId, message, ready: !!ready }).catch(() => {});
}

async function fetchCachedGzip(url) {
  let buf = null;
  try { const cache = await caches.open("tinyasr-models-v1");
    const hit = await cache.match(url); if (hit) buf = await hit.arrayBuffer();
  } catch {}
  if (!buf) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("model download " + resp.status + " " + url);
    buf = await resp.arrayBuffer();
    try { const cache = await caches.open("tinyasr-models-v1");
      await cache.put(url, new Response(buf.slice(0))); } catch {} // cache is best-effort
  }
  // HF may serve already-gunzipped via content-encoding; detect magic bytes.
  const head = new Uint8Array(buf.slice(0, 2));
  if (head[0] === 0x1f && head[1] === 0x8b) {
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  return buf;
}

async function initWasm() {
  if (x) return;
  const pick = async (name) => {
    const r = await fetch(chrome.runtime.getURL("wasm/" + name));
    return r.arrayBuffer();
  };
  let bytes = await pick("tinyasr-relaxed.wasm");
  if (!WebAssembly.validate(bytes)) bytes = await pick("tinyasr.wasm");
  const inst = await WebAssembly.instantiate(bytes, { env: { now: () => performance.now() / 1000 } });
  x = inst.instance.exports; MEM = x.memory;
}
function put(b) { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
function free(a) { x.tinyasr_dealloc(a[0], a[1]); }

async function loadModel(lang) {
  if (models[lang]) return;
  await initWasm();
  const [modelBuf, vadBuf] = await Promise.all([
    fetchCachedGzip(await modelUrl(lang)), fetchCachedGzip(await modelUrl("vad"))]);
  const a = put(new Uint8Array(modelBuf)), v = put(new Uint8Array(vadBuf));
  const err = x.tinyasr_alloc(256); mem()[err] = 0;
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  const e = str(err); x.tinyasr_dealloc(err, 256); free(a); free(v);
  if (!m) throw new Error(e || "tinyasr_load failed for " + lang);
  models[lang] = m;
}

function wordsText(words) {
  return (words || []).map(w => (w.join ? "" : " ") + w.text).join("").trim();
}
function handleEvents(ev, tabId) {
  for (const e of ev || []) {
    if (e.type === "commit") { committed = (committed + " " + wordsText(e.words)).trim(); partial = ""; }
    else if (e.type === "partial") partial = wordsText([...(e.open || []), ...(e.tail || [])]);
    else if (e.type === "replace") { committed = wordsText(e.words); partial = ""; }
  }
  const text = (committed + " " + partial).trim();
  if (text) emit(text.slice(-300), tabId);
  return text;
}

async function startSession(lang, tabId) {
  statusOut("TinyASR loading " + lang + " model…", tabId);
  await loadModel(lang);
  if (session) { try { x.tinyasr_session_free(session); } catch {} session = 0; }
  const l = put(new TextEncoder().encode(lang + "\0"));
  const err = x.tinyasr_alloc(512); mem()[err] = 0;
  session = x.tinyasr_session_new(models[lang], l[0], x.tinyasr_clock(), 1, 0, err, 512);
  const e = str(err); free(l); x.tinyasr_dealloc(err, 512);
  if (!session) throw new Error(e || "session_new failed");
  sessionLang = lang; sessionTab = tabId; committed = ""; partial = "";
  statusOut("TinyASR live (" + lang + ")", tabId, true);
}

function pushPcm(int16) {
  if (!session) return "";
  const f32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) f32[i] = int16[i] / 32768;
  const p = x.tinyasr_alloc(f32.length * 4);
  new Float32Array(MEM.buffer, p, f32.length).set(f32);
  let ev;
  try { ev = JSON.parse(str(x.tinyasr_session_push(session, p, f32.length))); }
  finally { x.tinyasr_dealloc(p, f32.length * 4); }
  return handleEvents(ev, sessionTab);
}
function finishSession() {
  if (!session) return (committed + " " + partial).trim();
  const ev = JSON.parse(str(x.tinyasr_session_finish(session)));
  const text = handleEvents(ev, sessionTab);
  x.tinyasr_session_free(session); session = 0;
  return text;
}

// Test API (used by test-evidence/run-test-tinyasr.cjs): transcribe a whole
// Float32Array / number[] of 16 kHz mono audio, return final text.
window.tinyasrTranscribe = async (samples, lang = "en") => {
  try { const s = await chrome.storage.local.get("tinyasrModelBase"); if (s.tinyasrModelBase) modelBaseOverride = s.tinyasrModelBase; } catch {}
  await startSession(lang, null);
  const arr = samples instanceof Float32Array ? samples : Float32Array.from(samples);
  for (let off = 0; off < arr.length; off += 16000) {
    const ch = arr.subarray(off, Math.min(off + 16000, arr.length));
    const i16 = new Int16Array(ch.length);
    for (let i = 0; i < ch.length; i++) i16[i] = Math.max(-1, Math.min(1, ch[i])) * 32767;
    pushPcm(i16);
  }
  return finishSession();
};
window.tinyasrReady = () => !!x;

let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !String(msg.type || "").startsWith("OFFSCREEN_")) return;
  queue = queue.then(async () => {
    try {
      if (msg.modelBase) modelBaseOverride = msg.modelBase;
      if (msg.type === "OFFSCREEN_INIT") await startSession(msg.lang || "en", msg.tabId);
      else if (msg.type === "OFFSCREEN_PCM") {
        if (!session) return; // model still loading: drop stale audio, INIT creates session
        if (sessionLang !== msg.lang) await startSession(msg.lang || "en", msg.tabId);
        sessionTab = msg.tabId;
        pushPcm(Int16Array.from(msg.pcm || []));
      } else if (msg.type === "OFFSCREEN_STOP") finishSession();
    } catch (err) {
      statusOut("TinyASR error: " + (err && err.message || err), msg.tabId);
    }
  });
  sendResponse({ ok: true });
});
setStatus("TinyASR engine idle (model loads on first use)");
