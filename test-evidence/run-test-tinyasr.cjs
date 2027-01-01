// Real TinyASR WASM test: speech video with NO captions -> captureStream ->
// offscreen Rust WASM + EN model (downloaded from HF, cached) -> overlay.
// Run: NODE_PATH=~/workspace/tools/node_modules xvfb-run -a node run-test-tinyasr.cjs
const { chromium } = require('playwright-core');
const http = require('http'); const fs = require('fs'); const path = require('path');
const EXT = path.resolve(__dirname, '..');
const CHROME = path.join(process.env.HOME, 'workspace/tools/browsers/chrome-stable/chrome-linux64/chrome');
const MIME = { '.html':'text/html', '.mp4':'video/mp4', '.wav':'audio/wav', '.gz':'application/gzip' };
const MODELS = path.join(process.env.HOME,'workspace/research/tinyasr-build/models');
const server = http.createServer((req,res)=>{
  const urlp = decodeURIComponent(req.url.split('?')[0]);
  const file = urlp.startsWith('/models/') ? path.join(MODELS, path.basename(urlp)) : path.join(__dirname, urlp);
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  const size = fs.statSync(file).size;
  const range = req.headers.range && req.headers.range.match(/bytes=(\d+)-(\d*)/);
  if (range) { const s=+range[1], e=range[2]?+range[2]:size-1;
    res.writeHead(206,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Content-Range':`bytes ${s}-${e}/${size}`,'Accept-Ranges':'bytes','Content-Length':e-s+1});
    return fs.createReadStream(file,{start:s,end:e}).pipe(res); }
  res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Accept-Ranges':'bytes','Content-Length':size});
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const profile=fs.mkdtempSync('/tmp/tinyasr-wasm-profile-');
  const ctx=await chromium.launchPersistentContext(profile,{executablePath:CHROME,headless:false,
    ignoreHTTPSErrors:true,viewport:{width:1100,height:800},
    args:[`--disable-extensions-except=${EXT}`,`--load-extension=${EXT}`,'--no-sandbox','--disable-dev-shm-usage','--disable-gpu',
      '--autoplay-policy=no-user-gesture-required','--proxy-server=http://127.0.0.1:18080']});
  const results={};
  try{
    let sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
    results.extensionId=new URL(sw.url()).host;
    await sw.evaluate((base)=>{chrome.storage.sync.set({enabled:true,showEN:true,showET:true,mode:'tinyasr',sourceLang:'en',fontSize:22});return chrome.storage.local.set({tinyasrModelBase:base+'/models/'})},base);
    const page=await ctx.newPage();
    page.on('console',m=>{if(m.type()==='error')console.log('PAGEERR',m.text().slice(0,300))});
    await page.goto(`${base}/speech-test.html`);
    // loop video so speech keeps flowing while model downloads/loads
    await page.evaluate(()=>{const v=document.querySelector('video');v.loop=true;v.muted=false;v.volume=1;v.play().catch(()=>{})});
    const deadline=Date.now()+90000; let state=null;
    while(Date.now()<deadline){
      await page.waitForTimeout(3000);
      state=await page.evaluate(()=>{const o=document.querySelector('#tinyasr-overlay');
        return o?{status:o.querySelector('.status').textContent,en:o.querySelector('.en').textContent,et:o.querySelector('.et').textContent,t:document.querySelector('video').currentTime}:null});
      state.debug=await sw.evaluate(()=>chrome.storage.local.get(['tinyasrDebug','tinyasrModelBase'])).catch(e=>String(e)); console.log(JSON.stringify(state));
      if(state && /tallin|recognition|welcome|speech/i.test(state.en) && state.et && state.et.toLowerCase()!==state.en.toLowerCase()) break;
    }
    await page.waitForTimeout(4000); state=await page.evaluate(()=>{const o=document.querySelector('#tinyasr-overlay');return{status:o.querySelector('.status').textContent,en:o.querySelector('.en').textContent,et:o.querySelector('.et').textContent}}); results.overlay=state;
    await page.screenshot({path:path.join(__dirname,'screenshot-tinyasr-dual.png')});
    // ET model load check via offscreen page test API (silence -> empty is ok, load must not throw)
    const off=await ctx.newPage();
    await off.goto(`chrome-extension://${results.extensionId}/offscreen.html`,{waitUntil:'commit',timeout:15000}).catch(()=>{}); await off.waitForTimeout(1000);
    results.etLoad=await off.evaluate(async()=>{
      try{ const t=await window.tinyasrTranscribe(new Float32Array(16000),'et');
        return {ok:true,text:t,status:document.getElementById('status').textContent}; }
      catch(e){ return {ok:false,error:String(e&&e.message||e)}; }
    });
    await off.screenshot({path:path.join(__dirname,'screenshot-tinyasr-offscreen-et.png')});
  } finally {
    fs.writeFileSync(path.join(__dirname,'results-tinyasr.json'),JSON.stringify(results,null,2));
    console.log('RESULTS',JSON.stringify(results,null,2));
    await ctx.close(); server.close();
  }
})().catch(e=>{console.error(e);process.exit(1)});
