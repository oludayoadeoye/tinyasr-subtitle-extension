# Privacy Policy — TinyASR Subtitles EN + ET

Last updated: 1 January 2027

TinyASR Subtitles EN + ET shows English and Estonian subtitles over video pages.

## What data is processed
- Caption text already present on the page you are watching (YouTube CC / HTML5 text tracks) is read locally to display the overlay.
- **Tab audio:** When a video has no captions and you enable TinyASR
  mode, the extension captures the current tab's audio solely to
  transcribe it on your device with the bundled TinyASR WebAssembly
  engine. Audio is not recorded, stored, or transmitted to us or to
  any server.
- **Model download:** On first TinyASR use, the English and/or
  Estonian speech model is downloaded over HTTPS from Hugging Face
  (TelegramMessenger/TinyASR) and cached locally in your browser.
  The download request necessarily reveals your IP address to
  Hugging Face, as with any web download. No caption text, audio,
  or browsing data is sent with it.
- **Translation:** To produce the second subtitle line, caption or
  transcript text may be sent over HTTPS to MyMemory, Google
  Translate, or a LibreTranslate instance when Chrome's on-device
  Translator is unavailable. Only that text and the language pair
  are sent.
- Microphone mode (optional, off by default) uses Chrome's Web Speech service; audio is processed by Chrome/Google under their policies. The extension does not record or store audio.
- Settings (languages, font size, mode) and a translation cache are stored locally in your browser (`chrome.storage`). They are not transmitted to us.
- **Remote code:** All JavaScript and WebAssembly code ships inside
  the extension package. Downloaded speech models are data files
  used by the bundled engine; no remote code is executed.

## What we do not do
- No analytics, tracking, advertising, or sale of data.
- No collection of browsing history, passwords, or personal information.
- No remote code execution; all extension code ships in the package.

## Contact
Questions: via the Chrome Web Store listing support link / GitHub repository.
