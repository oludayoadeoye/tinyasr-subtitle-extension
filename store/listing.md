# Chrome Web Store listing — TinyASR Subtitles EN + ET

**Name:** TinyASR Subtitles EN + ET
**Summary (≤132 chars):** Dual English + Estonian subtitles for YouTube and HTML5 video, with on-device TinyASR transcription when captions are missing.
**Category:** Education / Accessibility
**Language:** English (Estonian subtitles)
**Version:** 0.4.2

## Description
Watch video with English and Estonian subtitles at the same time —
white English line, yellow Estonian line.

- If the video has captions (YouTube CC / HTML5 text tracks, including
  in iframes), the extension reads them and translates the other line.
- If captions are missing, TinyASR Rust/WebAssembly transcribes the
  tab audio on your device. English and Estonian speech models
  (about 32 MB / 37 MB) download once on first TinyASR use and are
  then cached for offline transcription.
- Adjustable font size, toggle each language, choose source language.
- Built for Estonian learners and English/Russian speakers in Estonia.

Privacy: no account, no analytics, no tracking. Transcription runs
on-device. When Chrome's on-device translator is unavailable, caption
or transcript text only may be sent to a translation service to
produce the second line. See the privacy policy.

## Single purpose
Display dual English + Estonian subtitles over web video, using page
captions when available and on-device TinyASR transcription when they
are not.

## Remote code
No. All JavaScript and WebAssembly code ships inside the extension
package. Downloaded speech models are data files used by the bundled
engine; no remote code is executed. Only speech-model data files and
translation results are fetched.

## Data usage to declare (Developer Dashboard)
Website content (caption/transcript text handled for translation).
Do not claim "no data collected" while translation fallback sends
text out — declare it and certify: not sold, not used for unrelated
purposes, not for creditworthiness.

## Permission justifications
- `storage` — settings + translation/model cache, local only.
- `activeTab` / `scripting` — inject/operate the subtitle overlay
  on the video tab the user is watching.
- `tabCapture` — capture current tab audio, only in TinyASR mode,
  for on-device transcription; never recorded or transmitted.
- `offscreen` — run the TinyASR WASM engine in an offscreen document.
- Host `<all_urls>` — videos live on any site (YouTube, news,
  courses); overlay must run where the video is. Caption text is
  read only on pages with video.

## Assets in this folder
- `screenshot-1/2/3-1280x800.png` — store screenshots
- `promo-440x280.png` — small promo tile
- `privacy-policy.html` — host this at a public URL for the listing
- Icons: `../icons/icon16/32/48/128.png`
