// Dual EN+ET subtitle overlay for YouTube / any HTML5 video page.
// Pipeline (mode=auto): 1) existing captions (YouTube DOM / textTracks)
//   2) TinyASR WASM worker fed from video.captureStream() PCM (stub until
//      wasm+model bundled)  3) Web Speech API on microphone (last resort,
//      clearly labelled — it hears the room, not the video).
(function () {
  if (window.__tinyasrInjected) return;
  window.__tinyasrInjected = true;

  let settings = { enabled: true, showEN: true, showET: true, mode: "auto", sourceLang: "en", fontSize: 22 };
  let lastText = "", lastSource = "", worker = null, audioCtx = null, recognition = null;

  const overlay = document.createElement("div");
  overlay.id = "tinyasr-overlay";
  overlay.innerHTML = `<span class="line status"></span><span class="line en"></span><span class="line et"></span>`;
  const elStatus = overlay.querySelector(".status");
  const elEN = overlay.querySelector(".en");
  const elET = overlay.querySelector(".et");

  function mount() { if (!overlay.isConnected) document.documentElement.appendChild(overlay); applySettings(); }
  function status(t) { elStatus.textContent = t; elStatus.style.display = t ? "block" : "none"; }
  function applySettings() {
    overlay.classList.toggle("hidden", !settings.enabled);
    // Hide empty lines: otherwise two black pills sit on every page.
    elEN.style.display = settings.showEN && elEN.textContent ? "block" : "none";
    elET.style.display = settings.showET && elET.textContent ? "block" : "none";
    elEN.style.fontSize = elET.style.fontSize = settings.fontSize + "px";
  }

  async function show(text, source) {
    text = (text || "").replace(/\s+/g, " ").trim();
    if (!text || text === lastText) return;
    lastText = text; lastSource = source;
    const src = settings.sourceLang; // "en" | "et"
    const [en, et] = src === "en"
      ? [text, await TinyTranslator.translate(text, "en", "et")]
      : [await TinyTranslator.translate(text, "et", "en"), text];
    if (text !== lastText) return; // superseded while translating
    elEN.textContent = en; elET.textContent = et;
    applySettings();
    status(source);
  }

  // --- Source 1: captions already on the page (works today, no model) ---
  function pollCaptions() {
    if (!settings.enabled || settings.mode === "tinyasr" || settings.mode === "speech") return;
    const yt = [...document.querySelectorAll(".ytp-caption-segment")]
      .map(n => n.textContent).join(" ");
    if (yt.trim()) { show(yt, "captions"); return; }
    const v = document.querySelector("video");
    if (v && v.textTracks) {
      for (const track of v.textTracks) {
        if (track.mode === "showing" || track.mode === "hidden") {
          const cue = track.activeCues && track.activeCues[0];
          if (cue) { show(cue.text.replace(/<[^>]+>/g, ""), "captions"); return; }
        }
      }
    }
  }
  setInterval(pollCaptions, 400);
  // Ignore mutations inside our own overlay (status/text updates) so we
  // don't retrigger ourselves on every caption change.
  new MutationObserver((muts) => {
    if (muts.some(m => !overlay.contains(m.target))) pollCaptions();
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  // --- Source 2: TinyASR worker fed real video audio PCM ---
  function stopTinyASR() {
    if (worker) { try { worker.terminate(); } catch {} worker = null; }
    if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
  }

  async function createWorker() {
    // Direct Worker(chrome-extension://…) is blocked by page CSP on sites
    // like YouTube (verified in local Chrome test). Fetch the worker source
    // (web-accessible) and spawn it from a Blob URL instead.
    const url = chrome.runtime.getURL("tinyasr-worker.js");
    try {
      const src = await Promise.race([
        (await fetch(url)).text(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000)),
      ]);
      return new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    } catch {
      return new Worker(url); // last resort; throws if CSP blocks it too
    }
  }

  async function startTinyASR() {
    const video = document.querySelector("video");
    // Silent on non-video pages in auto mode (this script runs on <all_urls>);
    // only complain if the user explicitly picked TinyASR mode.
    if (!video) { if (settings.mode === "tinyasr") status("No video found"); return; }
    stopTinyASR(); // settings change / re-start must not stack workers
    try {
      worker = await createWorker();
    } catch { status("Worker blocked on this page"); return; }
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === "status") status(m.ready ? "TinyASR live" : m.message);
      if ((m.type === "partial" || m.type === "final") && m.text) show(m.text, "TinyASR");
    };
    // CSP-blocked blob workers fail async (no throw): surface it honestly.
    // Real fix for strict-CSP sites is running TinyASR in an offscreen
    // extension document and messaging PCM there (next step, see README).
    worker.onerror = () => { status("TinyASR worker blocked by page CSP — captions fallback"); worker = null; };
    // Blob workers can't resolve relative extension paths: pass asset URLs.
    worker.postMessage({ type: "init", lang: settings.sourceLang,
      wasmUrl: chrome.runtime.getURL("wasm/tinyasr_bg.wasm") });

    // captureStream: same-origin/CORS-clean video only; YouTube MSE often
    // yields silent/blocked audio — then tabCapture+offscreen is the path.
    let stream;
    try { stream = video.captureStream ? video.captureStream() : video.mozCaptureStream(); }
    catch { status("captureStream blocked (DRM/CORS) — captions fallback"); return; }
    if (!stream || !stream.getAudioTracks().length) { status("No capturable audio track — captions fallback"); return; }

    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const srcNode = audioCtx.createMediaStreamSource(stream);
    const proc = audioCtx.createScriptProcessor(4096, 1, 1); // deprecated but universal; AudioWorklet is the upgrade
    proc.onaudioprocess = (ev) => {
      const input = ev.inputBuffer.getChannelData(0);
      const ratio = audioCtx.sampleRate / 16000;
      const out = new Int16Array(Math.floor(input.length / ratio));
      for (let i = 0; i < out.length; i++) {
        const s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        out[i] = s * 0x7fff;
      }
      worker && worker.postMessage({ type: "pcm", pcm: out }, [out.buffer]);
    };
    srcNode.connect(proc); proc.connect(audioCtx.destination);
  }

  // --- Source 3: Web Speech (microphone) fallback ---
  function startSpeech() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { status("Web Speech not available in this browser"); return; }
    recognition = new SR();
    recognition.lang = settings.sourceLang === "et" ? "et-EE" : "en-US";
    recognition.continuous = true; recognition.interimResults = true;
    recognition.onresult = (e) => {
      const t = [...e.results].slice(-1)[0][0].transcript;
      show(t, "mic (Web Speech)");
    };
    recognition.onerror = (e) => status("Web Speech: " + e.error);
    recognition.onend = () => { if (settings.mode === "speech" && settings.enabled) try { recognition.start(); } catch {} };
    recognition.start();
    status("Listening to microphone…");
  }

  function start() {
    mount();
    if (!settings.enabled) { stopTinyASR(); return; }
    if (settings.mode === "tinyasr") startTinyASR();
    if (settings.mode === "speech") startSpeech();
    if (settings.mode === "auto") {
      // Captions first: only spin up audio capture if no caption text has
      // appeared after a grace period, and only on pages with a video.
      // (No "Waiting…" pill: it would sit on every non-video page.)
      // Retry periodically: on YouTube the <video> often appears seconds
      // after the content script runs, so a one-shot check misses it.
      const tryAuto = () => {
        if (settings.enabled && settings.mode === "auto" && !lastText && !worker &&
            document.querySelector("video")) startTinyASR();
      };
      setTimeout(tryAuto, 2500);
      if (!window.__tinyasrAutoTimer) window.__tinyasrAutoTimer = setInterval(tryAuto, 5000);
    }
  }

  chrome.storage.sync.get(settings, (s) => { settings = { ...settings, ...s }; start(); });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "SETTINGS_CHANGED") {
      settings = { ...settings, ...msg.settings }; applySettings();
      if (recognition) try { recognition.stop(); } catch {}
      start();
    }
  });
  // SPA navigation (YouTube): re-mount overlay
  setInterval(mount, 2000);
})();
