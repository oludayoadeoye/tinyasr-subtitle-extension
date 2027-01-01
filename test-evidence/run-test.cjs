// Load the unpacked extension in local Chrome (Playwright + CDP under the
// hood) and screenshot the EN/ET overlay on: 1) HTML5 video + <track>,
// 2) simulated YouTube caption DOM, 3) real YouTube (best effort).
// Run: xvfb-run -a node run-test.cjs   (NODE_PATH=~/workspace/tools/node_modules)
const { chromium } = require('playwright-core');
const http = require('http');
const fs = require('fs');
const path = require('path');

const EXT = path.resolve(__dirname, '..');
const CHROME = path.join(process.env.HOME, 'workspace/tools/browsers/chrome-stable/chrome-linux64/chrome');
const OUT = __dirname;
const results = { extensionLoaded: false, extensionId: null, pages: {}, consoleErrors: [] };

const MIME = { '.html': 'text/html', '.vtt': 'text/vtt', '.mp4': 'video/mp4' };
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/favicon')) { res.writeHead(204); return res.end(); }
  const file = path.join(OUT, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(OUT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  const type = MIME[path.extname(file)] || 'application/octet-stream';
  const size = fs.statSync(file).size;
  const range = req.headers.range && req.headers.range.match(/bytes=(\d+)-(\d*)/);
  if (range) { // Chrome needs Range support to seek in the mp4
    const start = +range[1], end = range[2] ? +range[2] : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`,
                         'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size });
  fs.createReadStream(file).pipe(res);
});

async function overlayState(page) {
  return page.evaluate(() => {
    const o = document.querySelector('#tinyasr-overlay');
    if (!o) return { present: false };
    const pick = (sel) => {
      const el = o.querySelector(sel);
      const r = el.getBoundingClientRect();
      return { text: el.textContent, display: getComputedStyle(el).display,
               color: getComputedStyle(el).color, w: Math.round(r.width), h: Math.round(r.height) };
    };
    return { present: true, status: pick('.status'), en: pick('.en'), et: pick('.et') };
  });
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync('/tmp/tinyasr-profile-');
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: CHROME,
    headless: false,
    ignoreHTTPSErrors: true, // VM egress proxy MITM cert (same as google-chrome wrapper)
    viewport: { width: 1100, height: 800 },
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      // VM egress proxy needs auth, which --proxy-server can't embed;
      // ~/workspace/tools/bin/auth-proxy.py forwards 127.0.0.1:18080 with auth.
      ...(process.env.HTTPS_PROXY || process.env.https_proxy
        ? ['--proxy-server=http://127.0.0.1:18080'] : []),
    ],
  });
  try {
    // Extension service worker => extension actually loaded
    let sw = ctx.serviceWorkers()[0];
    if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 }).catch(() => null);
    if (sw) {
      results.extensionLoaded = true;
      results.extensionId = new URL(sw.url()).host;
    }

    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') results.consoleErrors.push(m.text().slice(0, 300)); });
    page.on('pageerror', e => results.consoleErrors.push('pageerror: ' + String(e).slice(0, 300)));

    // 1) HTML5 video + captions track
    await page.goto(`${base}/test-page.html`);
    await page.waitForTimeout(2500);
    results.pages.html5Track = await overlayState(page);
    await page.screenshot({ path: path.join(OUT, 'screenshot-html5-track.png') });
    // seek into second cue
    await page.evaluate(() => { const v = document.querySelector('video'); v.currentTime = 5; v.play().catch(() => {}); });
    await page.waitForTimeout(1500);
    results.pages.html5TrackCue2 = await overlayState(page);
    await page.screenshot({ path: path.join(OUT, 'screenshot-html5-track-cue2.png') });

    // 2) Simulated YouTube caption DOM
    await page.goto(`${base}/youtube-sim.html`);
    await page.waitForTimeout(2000);
    results.pages.youtubeSim = await overlayState(page);
    await page.screenshot({ path: path.join(OUT, 'screenshot-youtube-sim.png') });
    await page.waitForTimeout(2500); // caption text changes at 3.5s
    results.pages.youtubeSimCue2 = await overlayState(page);
    await page.screenshot({ path: path.join(OUT, 'screenshot-youtube-sim-cue2.png') });

    // 3) Page with NO video: overlay should not show empty pills / status
    await page.goto(`${base}/captions.vtt`);
    await page.waitForTimeout(1200);
    results.pages.noVideo = await overlayState(page);
    await page.screenshot({ path: path.join(OUT, 'screenshot-no-video.png') });

    // 4) Real YouTube (best effort: network/consent/ads may block)
    try {
      // "Me at the zoo" — short, spoken English, auto-captions available.
      // waitUntil commit: domcontentloaded often never fires through the proxy.
      await page.goto('https://www.youtube.com/watch?v=jNQXAC9IVRw', { timeout: 60000, waitUntil: 'commit' });
      await page.waitForTimeout(8000);
      // dismiss consent if present, enable CC if button exists
      for (const label of ['Accept all', 'Reject all', 'I agree']) {
        const b = page.getByRole('button', { name: label }).first();
        if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(2000); break; }
      }
      // DOM click: player controls auto-hide, so visibility checks miss CC
      await page.evaluate(() => {
        const b = document.querySelector('.ytp-subtitles-button');
        if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
      }).catch(() => {});
      // Ensure playing + loop the 19s clip so captions keep flowing
      await page.evaluate(() => {
        const v = document.querySelector('video');
        if (v) { v.muted = true; v.loop = true; if (v.paused) v.play().catch(() => {}); }
      }).catch(() => {});
      await page.waitForTimeout(15000);
      let segs = await page.locator('.ytp-caption-segment').allTextContents().catch(() => []);
      if (!segs.length) { // retry CC via DOM + ensure playing (don't click video: pauses it)
        await page.evaluate(() => {
          const b = document.querySelector('.ytp-subtitles-button');
          if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
          const v = document.querySelector('video');
          if (v) { v.muted = true; v.loop = true; v.play().catch(() => {}); }
        }).catch(() => {});
        await page.waitForTimeout(12000);
        segs = await page.locator('.ytp-caption-segment').allTextContents().catch(() => []);
      }
      results.pages.youtubeReal = {
        ccPressed: await page.locator('.ytp-subtitles-button').first()
          .getAttribute('aria-pressed').catch(() => null),
        title: await page.title(),
        url: page.url(),
        captionSegments: await page.locator('.ytp-caption-segment').allTextContents().catch(() => []),
        videoState: await page.evaluate(() => {
          const v = document.querySelector('video');
          return v ? { paused: v.paused, currentTime: +v.currentTime.toFixed(2),
                       duration: v.duration, readyState: v.readyState } : null;
        }).catch(() => null),
        overlay: await overlayState(page),
      };
      await page.screenshot({ path: path.join(OUT, 'screenshot-youtube-real.png') });
    } catch (e) {
      results.pages.youtubeReal = { error: String(e).slice(0, 400) };
      await page.screenshot({ path: path.join(OUT, 'screenshot-youtube-real.png') }).catch(() => {});
    }
  } finally {
    await ctx.close().catch(() => {});
    server.close();
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch(e => { console.error('TEST FAILED', e); process.exit(1); });
