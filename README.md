# TinyASR Subtitles EN + ET

Chrome extension that shows English and Estonian subtitles together
on YouTube and other HTML5 video pages.

- English: white line
- Estonian: yellow line
- Version: 0.4.1

## How it works

1. If the video has captions, the extension reads them.
2. If captions are unavailable, TinyASR Rust/WASM transcribes the
   video audio on-device.
3. The other language is translated and shown at the same time.

English and Estonian speech models download on first TinyASR use
(about 32 MB and 37 MB) and are then cached for offline transcription.

## Install for testing

1. Download and unzip `tinyasr-subtitle-extension.zip`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the unzipped folder.
5. Open a video page and play a video.

Use the extension popup to choose the source language, subtitle
languages, mode, and font size.

## Privacy

TinyASR transcription runs on-device after the model download.
When Chrome's on-device translator is unavailable, caption or
transcript text may be sent to a translation service to produce the
second subtitle line. See `store/privacy-policy.md`.

## Known limits

- Some DRM, CORS, or MSE-protected videos may block audio capture.
- First TinyASR use needs network access to download the model.
- Translation quality depends on the provider available in Chrome.

## Development

- `content.js` — video detection, caption reading, overlay, audio capture
- `offscreen.js` — TinyASR WASM engine
- `translator.js` — English/Estonian translation
- `background.js` — message relay and offscreen-document management
- `popup.html` — settings
- `wasm/` — compiled TinyASR WebAssembly
- `store/` — Chrome Web Store listing, screenshots, and privacy policy

Test history and evidence: [TESTING.md](TESTING.md)
