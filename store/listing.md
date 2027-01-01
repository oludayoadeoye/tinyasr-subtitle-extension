# Chrome Web Store listing — TinyASR Subtitles EN + ET

**Name:** TinyASR Subtitles EN + ET
**Summary (≤132 chars):** Dual English + Estonian subtitles overlay for YouTube and HTML5 video. Learn Estonian while you watch.
**Category:** Education / Accessibility
**Language:** English (Estonian subtitles)

## Description
Watch any video with English and Estonian subtitles at the same time.

TinyASR Subtitles EN + ET reads the captions already on the page (YouTube CC, HTML5 text tracks — including players inside iframes) and shows a clean dual overlay: white English line, yellow Estonian line. Perfect for Estonian learners, Russian/English speakers in Estonia, and anyone who wants to follow along in both languages.

Features:
- Dual EN + ET overlay on YouTube and HTML5 video pages
- EN↔ET translation: Chrome on-device Translator when available, free translation APIs as fallback, cached locally
- Adjustable font size, toggle each language, choose source language
- Microphone Web Speech fallback (en-US / et-EE)
- TinyASR WASM-ready: on-device speech recognition interface built in (model packs coming; no fabricated transcripts)

Privacy: no tracking, no analytics. Caption text is sent to translation services only when on-device translation is unavailable. See privacy policy.

## Permission justifications
- `storage`: save your settings and translation cache locally.
- `activeTab` / `scripting`: inject the subtitle overlay into the video page you are watching.
- `tabCapture` / `offscreen`: capture tab audio for on-device TinyASR speech recognition when a video has no captions (offscreen document runs the recogniser). Not used to record or transmit audio.
- Host permissions `<all_urls>`: videos live on any site (YouTube, news, courses); the overlay must run where the video is. Caption text is only read on pages with video.

## Single purpose
Display dual English + Estonian subtitles over web video.

## Assets in this folder
- `screenshot-1/2/3-1280x800.png` — store screenshots
- `promo-440x280.png` — small promo tile
- `privacy-policy.html` — host this URL for the listing (e.g. GitHub Pages)
- Icons: `../icons/icon16/32/48/128.png`
