// Non-YouTube public video sites test. Run: xvfb-run -a node run-test-non-youtube.cjs
const { chromium } = require('playwright-core');
const fs = require('fs'); const path = require('path');
const EXT = path.resolve(__dirname, '..');
const CHROME = path.join(process.env.HOME, 'workspace/tools/browsers/chrome-stable/chrome-linux64/chrome');
const OUT = __dirname;
const sites = process.env.SITES2 ? [
  { name:'mdn-interactive-track', url:'https://interactive-examples.mdn.mozilla.net/pages/tabbed/track.html' },
  { name:'shaka-demo', url:'https://shaka-player-demo.appspot.com/' },
  { name:'ted-talk', url:'https://www.ted.com/talks/ken_robinson_do_schools_kill_creativity' },
  { name:'wikimedia-small', url:'https://commons.wikimedia.org/wiki/File:Curiosity%27s_Seven_Minutes_of_Terror.ogv' },
] : [
  { name:'mdn-track', url:'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/track' },
  { name:'wikimedia-commons', url:'https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm' },
  { name:'archive-org', url:'https://archive.org/details/BigBuckBunny_124' },
  { name:'w3schools-video', url:'https://www.w3schools.com/html/html5_video.asp' },
  { name:'vimeo', url:'https://vimeo.com/76979871' },
];
async function overlayState(page){
  return page.evaluate(()=>{
    const o=document.querySelector('#tinyasr-overlay');
    const vids=[...document.querySelectorAll('video')].map(v=>({src:(v.currentSrc||v.src||'').slice(0,160),paused:v.paused,currentTime:+v.currentTime.toFixed(2),duration:v.duration||null,readyState:v.readyState,tracks:[...v.textTracks].map(t=>({kind:t.kind,label:t.label,language:t.language,mode:t.mode,activeCues:t.activeCues?t.activeCues.length:0}))}));
    if(!o) return {present:false,videos:vids};
    const pick=s=>{const el=o.querySelector(s); if(!el) return null; const r=el.getBoundingClientRect(); return {text:el.textContent,display:getComputedStyle(el).display,w:Math.round(r.width),h:Math.round(r.height)};};
    return {present:true,status:pick('.status'),en:pick('.en'),et:pick('.et'),videos:vids};
  }).catch(e=>({error:String(e).slice(0,300)}));
}
(async()=>{
  const profile=fs.mkdtempSync('/tmp/tinyasr-profile-');
  const ctx=await chromium.launchPersistentContext(profile,{executablePath:CHROME,headless:false,ignoreHTTPSErrors:true,viewport:{width:1100,height:800},
    args:[`--disable-extensions-except=${EXT}`,`--load-extension=${EXT}`,'--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--autoplay-policy=no-user-gesture-required','--mute-audio',
      ...((process.env.HTTPS_PROXY||process.env.https_proxy)?['--proxy-server=http://127.0.0.1:18080']:[])]});
  const results={extensionLoaded:false,extensionId:null,sites:{},consoleErrors:[]};
  try{
    let sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000}).catch(()=>null);
    if(sw){results.extensionLoaded=true;results.extensionId=new URL(sw.url()).host;}
    const page=await ctx.newPage();
    page.on('console',m=>{if(m.type()==='error')results.consoleErrors.push(m.text().slice(0,250));});
    for(const s of sites){
      try{
        await page.goto(s.url,{timeout:60000,waitUntil:'commit'});
        await page.waitForTimeout(6000);
        // try play + enable tracks
        for(const f of page.frames()){ await f.evaluate(()=>{document.querySelectorAll('video').forEach(v=>{v.muted=true;[...v.textTracks].forEach(t=>{if(t.kind==='captions'||t.kind==='subtitles')t.mode='showing';});v.play().catch(()=>{});});}).catch(()=>{}); }
        await page.waitForTimeout(6000);
        results.sites[s.name]={url:page.url(),title:await page.title().catch(()=>''),overlay:await overlayState(page),frames:await Promise.all(page.frames().map(async f=>({url:f.url().slice(0,120),overlay:await overlayState(f)})))};
        await page.screenshot({path:path.join(OUT,`screenshot-nonyt-${s.name}.png`)}).catch(()=>{});
        console.log(s.name, JSON.stringify(results.sites[s.name]).slice(0,800));
      }catch(e){ results.sites[s.name]={error:String(e).slice(0,400)}; console.log(s.name,'ERR',String(e).slice(0,300)); }
    }
  }finally{ await ctx.close().catch(()=>{}); }
  fs.writeFileSync(path.join(OUT,'results-non-youtube.json'),JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exit(1);});
