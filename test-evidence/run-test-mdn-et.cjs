// MDN track page: verify ET line is real Estonian, distinct from EN.
// Run: NODE_PATH=~/workspace/tools/node_modules xvfb-run -a node run-test-mdn-et.cjs
const { chromium } = require('playwright-core');
const fs = require('fs'); const path = require('path');
const EXT = path.resolve(__dirname, '..');
const CHROME = path.join(process.env.HOME, 'workspace/tools/browsers/chrome-stable/chrome-linux64/chrome');
const OUT = __dirname;
async function overlayState(frame){
  return frame.evaluate(()=>{
    const o=document.querySelector('#tinyasr-overlay'); if(!o) return null;
    const pick=s=>{const el=o.querySelector(s);return el?{text:el.textContent,display:getComputedStyle(el).display,color:getComputedStyle(el).color}:null;};
    return {status:pick('.status'),en:pick('.en'),et:pick('.et')};
  }).catch(()=>null);
}
(async()=>{
  const profile=fs.mkdtempSync('/tmp/tinyasr-profile-');
  const ctx=await chromium.launchPersistentContext(profile,{executablePath:CHROME,headless:false,ignoreHTTPSErrors:true,viewport:{width:1100,height:800},
    args:[`--disable-extensions-except=${EXT}`,`--load-extension=${EXT}`,'--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--autoplay-policy=no-user-gesture-required','--mute-audio','--proxy-server=http://127.0.0.1:18080']});
  const results={};
  try{
    let sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000}).catch(()=>null);
    results.extensionLoaded=!!sw; if(sw) results.extensionId=new URL(sw.url()).host;
    const page=await ctx.newPage();
    await page.goto('https://interactive-examples.mdn.mozilla.net/pages/tabbed/track.html',{timeout:60000,waitUntil:'commit'});
    await page.waitForTimeout(5000);
    for(const f of page.frames()){ await f.evaluate(()=>{document.querySelectorAll('video').forEach(v=>{v.muted=true;[...v.textTracks].forEach(t=>{if(t.kind==='captions'||t.kind==='subtitles')t.mode='showing';});v.play().catch(()=>{});});}).catch(()=>{}); }
    // Wait until ET line populated and distinct from EN (translation API round-trip)
    let best=null;
    for(let i=0;i<30;i++){
      await page.waitForTimeout(1000);
      for(const f of page.frames()){
        const s=await overlayState(f);
        if(s&&s.en&&s.en.text&&s.et&&s.et.text){ best={frameUrl:f.url(),...s}; if(s.et.text.toLowerCase()!==s.en.text.toLowerCase()) break; }
      }
      if(best&&best.et.text.toLowerCase()!==best.en.text.toLowerCase()) break;
    }
    results.overlay=best;
    results.etDistinctFromEn=!!(best&&best.et.text&&best.en.text&&best.et.text.toLowerCase()!==best.en.text.toLowerCase());
    await page.screenshot({path:path.join(OUT,'screenshot-mdn-et-fixed.png')});
    console.log(JSON.stringify(results,null,2));
  }finally{ await ctx.close().catch(()=>{}); }
  fs.writeFileSync(path.join(OUT,'results-mdn-et.json'),JSON.stringify(results,null,2));
  if(!results.etDistinctFromEn) process.exit(2);
})().catch(e=>{console.error(e);process.exit(1);});
