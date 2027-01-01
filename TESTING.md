# Testing history

Chronological test evidence for TinyASR Subtitles EN + ET. Current usage is in README.md.

## Local Chrome test (1 Jan 2027, Playwright + Chrome for Testing 159, Xvfb)
Harness + screenshots + `results.json` in `test-evidence/`
(`xvfb-run -a node test-evidence/run-test.cjs`, needs
`NODE_PATH=~/workspace/tools/node_modules` and the local auth-proxy on
127.0.0.1:18080 for real-YouTube egress).
- Extension loads unpacked (service worker up). ✅
- HTML5 `<video>` + captions `<track>`: overlay EN (white) + ET (yellow),
  both cues, updates on cue change. ✅ screenshot-html5-track*.png
- Simulated YouTube caption DOM (`.ytp-caption-segment`): same, both cues. ✅
- Non-video page: overlay fully hidden (empty-pill bug fixed). ✅
- Real YouTube ("Me at the zoo", CC on, video playing): overlay present,
  but no caption segments rendered in this VM session (caption fetch
  blocked via proxy) and the TinyASR worker is blocked by YouTube page
  CSP even via Blob URL — status pill says so honestly. Fix for real
  TinyASR on YouTube: run it in an **offscreen extension document**
  (extension CSP) and message PCM/transcripts to the content script.
- ET line in tests is the dictionary stub (Chrome Translator API not
  available in this Chrome build), e.g. "aitäh sina hea hommik inimesed".

## Non-YouTube public-site test (1 Jan 2027)
Harness `test-evidence/run-test-non-youtube.cjs` (batch 2 via `SITES2=1`),
results `results-non-youtube.json` / `results-non-youtube-batch2.json`,
screenshots `screenshot-nonyt-*.png`.
- MDN `<track>` page + MDN interactive demo: ✅ EN/ET overlay from the
  captions track ("Somebody must've stolen the crown jewels"; ET line
  identical — dictionary stub has none of those words). This required a
  fix: `all_frames: true` + `match_about_blank` + `match_origin_as_fallback`
  in manifest.json, because MDN/Vimeo/TED-style players live in iframes.
- W3Schools HTML5 video + Shaka Player demo + Wikimedia Commons
  (Big Buck Bunny): video detected, no caption text available/active, so
  overlay showed the honest "TinyASR WASM/model not bundled yet" status.
  Wikimedia 4K video did not progress in the VM (currentTime 0).
- Archive.org + Vimeo pages: overlay injected, but no `<video>` in any
  frame in this VM session (player did not load); TED page failed to load
  through the VM proxy (ERR_EMPTY_RESPONSE). Not verified there yet.

## ET translation fix (1 Jan 2027, v0.4.0)
Dictionary stub left unknown words as yellow English (MDN screenshot).
Now: Chrome Translator API first, then background service worker free-API
chain MyMemory → Google GTX → LibreTranslate public instances, then
content-script direct fetch (MyMemory/Google, CORS *), dictionary only as
last resort and never identical-to-EN (honest "[ET tõlge pole saadaval]"
prefix if all fail). Cache: in-memory + chrome.storage.local.
Note: MyMemory free quota is per-IP/day (exhausted on shared VM egress,
429) — Google GTX fallback carried the test. Background SW fetch bypasses
the VM proxy and fails there; direct content fetch is the VM-proof path,
background is the CSP-proof path in a normal browser.
Verified MDN interactive track page, local Chrome:
EN "Somebody must've stolen the crown jewels" →
ET "Keegi vist varastas kroonijuveelid" ✅
`test-evidence/screenshot-mdn-et-fixed.png`, `results-mdn-et.json`,
harness `run-test-mdn-et.cjs`.
Privacy note: caption text is sent to the translation APIs above unless
Chrome on-device Translator is available.

## Real TinyASR Rust WASM (v0.4.0, 1 Jan 2027)
Built from dkaraush/tinyasr (Apache-2.0) with Rust 1.101 stable,
wasm32-unknown-unknown, SIMD128 + relaxed-SIMD variants in `wasm/`
(single-thread; MT build needs nightly+COOP/COEP, not used).
Engine runs in an offscreen extension document (`offscreen.html/js`),
so YouTube page CSP cannot block it. Content script captures video
audio (`captureStream`, 16 kHz PCM16, 0.5 s chunks) -> background relay
-> offscreen session -> committed/partial events -> EN/ET overlay.
Models download on first use from Hugging Face TelegramMessenger/TinyASR
and cache in Cache Storage: EN `en-ru-uk.tzf.gz` (~32 MiB),
ET `hu-fi-et.tzf.gz` (~37 MiB), Silero VAD (~1.9 MiB). Not bundled in
the zip (Web Store size). First TinyASR use needs network + ~1 min;
after that transcription is on-device/offline. Caption text translation
still uses the provider chain above unless Chrome Translator is present.
Known limits: captureStream can be silent/blocked on DRM/CORS/MSE video
(some YouTube); tabCapture path still needs a user-gesture popup flow.

Tested 1 Jan 2027 local Chrome (Playwright, Chrome for Testing 159):
speech video with NO captions (ffmpeg flite TTS, looped) ->
captureStream -> offscreen WASM -> overlay EN
"...real time speech recognition in English. Hello, welcome to..."
(`test-evidence/screenshot-tinyasr-wasm.png`, `results-tinyasr.json`,
harness `run-test-tinyasr.cjs` serving models locally via
`tinyasrModelBase` override because VM proxy blocks HF CDN in Chrome).
ET model (`hu-fi-et`) also loaded + session started in same run.
ET translation line was empty in VM (translation APIs 429/CORS there);
source line now shows immediately without waiting for translation.

## Dual EN+ET in WASM mode (v0.4.1, 1 Jan 2027)
Fixed race: streaming WASM partials discarded finished translations,
leaving ET empty. Now debounced translation of latest text, finished
translation always shown then re-translated. Verified local Chrome,
no-caption speech video: EN white + ET yellow simultaneously,
`test-evidence/screenshot-tinyasr-dual.png`, `results-tinyasr.json`.
ET in VM test is dictionary-grade (MyMemory quota 429 on shared egress,
Google GTX CORS-blocked from http test origin); real browser uses
Chrome Translator / background API chain first.
