// Service worker: settings defaults, tabCapture stream id, and
// EN<->ET translation via free APIs. Fetching here (not in the content
// script) avoids page CSP connect-src and CORS blocks; host_permissions
// <all_urls> covers the provider origins.
//
// Provider chain (first real, distinct result wins):
//   1. MyMemory  api.mymemory.translated.net (free, quota per IP/day)
//   2. Google GTX translate.googleapis.com/translate_a/single
//   3. LibreTranslate public instances (may need key / be down)
// Chrome's on-device Translator API is tried first in translator.js.
// Results cached in-memory + chrome.storage.local (survives SW restart).
const memCache = new Map();
const inflight = new Map();

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.set({
    enabled: true, showEN: true, showET: true,
    mode: "auto", sourceLang: "en", fontSize: 22
  });
});

function clean(text, source) {
  if (!text || typeof text !== "string") return null;
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (t.toLowerCase() === source.trim().toLowerCase()) return null; // not a translation
  if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID|NO QUERY SPECIFIED/i.test(t)) return null;
  return t;
}

async function fetchWithTimeout(url, opts = {}, ms = 6000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); }
  finally { clearTimeout(timer); }
}

async function viaMyMemory(text, from, to) {
  const u = "https://api.mymemory.translated.net/get?q=" +
    encodeURIComponent(text.slice(0, 480)) +
    "&langpair=" + encodeURIComponent(from + "|" + to);
  const r = await fetchWithTimeout(u);
  if (!r.ok) return null;
  const j = await r.json();
  if (String(j.responseStatus) !== "200") return null;
  return clean(j.responseData && j.responseData.translatedText, text);
}

async function viaGoogleGTX(text, from, to) {
  const u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" +
    from + "&tl=" + to + "&dt=t&q=" + encodeURIComponent(text);
  const r = await fetchWithTimeout(u);
  if (!r.ok) return null;
  const j = await r.json();
  const out = Array.isArray(j) && Array.isArray(j[0])
    ? j[0].map(seg => (seg && seg[0]) || "").join("") : null;
  return clean(out, text);
}

async function viaLibreTranslate(text, from, to) {
  const hosts = ["https://libretranslate.com", "https://lt.vern.cc"];
  for (const h of hosts) {
    try {
      const r = await fetchWithTimeout(h + "/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: text, source: from, target: to, format: "text" })
      }, 5000);
      if (!r.ok) continue;
      const j = await r.json();
      const out = clean(j.translatedText, text);
      if (out) return out;
    } catch { /* next host */ }
  }
  return null;
}

async function translateRemote(text, from, to) {
  const key = from + ">" + to + ":" + text;
  if (memCache.has(key)) return { text: memCache.get(key), provider: "cache" };
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    try {
      const stored = await chrome.storage.local.get("trcache");
      const hit = stored.trcache && stored.trcache[key];
      if (hit) { memCache.set(key, hit); return { text: hit, provider: "cache" }; }
    } catch {}
    for (const [name, fn] of [["mymemory", viaMyMemory], ["google-gtx", viaGoogleGTX], ["libretranslate", viaLibreTranslate]]) {
      try {
        const out = await fn(text, from, to);
        if (out) {
          memCache.set(key, out);
          try {
            const stored = await chrome.storage.local.get("trcache");
            const trcache = stored.trcache || {};
            if (Object.keys(trcache).length > 1000) Object.keys(trcache).slice(0, 500).forEach(k => delete trcache[k]);
            trcache[key] = out;
            await chrome.storage.local.set({ trcache });
          } catch {}
          return { text: out, provider: name };
        }
      } catch { /* next provider */ }
    }
    return { text: null, provider: null };
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "TRANSLATE") {
    translateRemote(String(msg.text || ""), msg.from || "en", msg.to || "et")
      .then(sendResponse)
      .catch(() => sendResponse({ text: null, provider: null }));
    return true; // async
  }
  if (msg.type === "GET_TAB_STREAM_ID") {
    chrome.tabCapture.getMediaStreamId(
      { targetTabId: sender.tab && sender.tab.id },
      (streamId) => sendResponse({ streamId, error: chrome.runtime.lastError?.message })
    );
    return true; // async
  }
  if (msg.type === "TINYASR_INIT" || msg.type === "TINYASR_PCM" || msg.type === "TINYASR_STOP") {
    const tabId = sender.tab && sender.tab.id;
    Promise.all([ensureOffscreen(), chrome.storage.local.get("tinyasrModelBase").catch(()=>({}))])
      .then(([,s])=>chrome.runtime.sendMessage({
      type: "OFFSCREEN_" + msg.type.slice(8), lang: msg.lang, pcm: msg.pcm, tabId, modelBase: s.tinyasrModelBase
    })).catch(e=>{ if(tabId!=null) chrome.tabs.sendMessage(tabId,{type:"TINYASR_STATUS",message:"TinyASR offscreen failed: "+e.message}).catch(()=>{}); });
    return;
  }
  if ((msg.type === "TINYASR_EVENT" || msg.type === "TINYASR_STATUS") && msg.tabId != null) {
    chrome.tabs.sendMessage(msg.tabId, msg).catch(()=>{});
    return;
  }
  if (msg.type === "SETTINGS_CHANGED") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, msg).catch(() => {});
    });
  }
});

// --- TinyASR offscreen engine relay ---
let offscreenReady=null;
async function ensureOffscreen(){
  if(offscreenReady) return offscreenReady;
  offscreenReady=(async()=>{
    const ctxs=await chrome.runtime.getContexts({contextTypes:["OFFSCREEN_DOCUMENT"]}).catch(()=>[]);
    if(!ctxs.length) await chrome.offscreen.createDocument({url:"offscreen.html",reasons:["WORKERS"],justification:"Run TinyASR Rust WASM speech recognition on video audio"});
  })();
  try{await offscreenReady}catch(e){offscreenReady=null;throw e}
}
