// Optional, explicit real-site probe. Never attaches to the user's browser/profile.
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const probes=[
  {site:'YouTube VOD',url:'https://www.youtube.com/watch?v=ASCMw-UCafA',selector:'#movie_player > .html5-video-container > video.html5-main-video'},
  {site:'Chzzk VOD',url:'https://chzzk.naver.com/video/15332439',selector:'.webplayer-internal-core-source-container .webplayer-internal-video'}
];
const browser=await chromium.launch({channel:'chromium',headless:true});
const context=await browser.newContext();const results=[];
try{
  for(const probe of probes){
    const page=await context.newPage();const r={site:probe.site,url:probe.url,status:'UNVERIFIED'};
    try{
      await page.goto(probe.url,{waitUntil:'domcontentloaded',timeout:15000});
      const media=page.locator(probe.selector);await media.waitFor({state:'attached',timeout:12000});
      await page.waitForFunction(selector=>{const v=document.querySelector(selector);return v?.readyState>=3;},probe.selector,{timeout:12000});
      r.before=await media.evaluate(v=>({paused:v.paused,readyState:v.readyState,duration:Number.isFinite(v.duration)?v.duration:null,error:v.error?.code??null}));
      // Muted play avoids audio playback on the user's machine; this is not an acoustic test.
      r.control=await media.evaluate(async v=>{
        v.muted=true;
        const play=()=>Promise.race([v.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error('play timeout')),4000))]);
        try{await play();const initiallyPlaying=!v.paused;v.pause();const pauseConfirmed=initiallyPlaying&&v.paused;await play();return {initiallyPlaying,pauseConfirmed,playConfirmed:!v.paused,playerMuted:v.muted};}
        catch(error){return {pauseConfirmed:false,playConfirmed:false,error:String(error)};}
      });
      r.status=r.control.pauseConfirmed&&r.control.playConfirmed?'STANDARD_MEDIA_CONTROL_ONLY':'PARTIAL';
      r.ui=await page.locator('button').evaluateAll(buttons=>buttons.map(b=>b.getAttribute('aria-label')??b.textContent?.trim()).filter(x=>x&&/일시중지|일시정지|재생|Pause|Play/.test(x)).slice(0,8));
    }catch(error){r.error=String(error).split('\n').slice(0,3).join(' ');}
    results.push(r);console.log(JSON.stringify(r));await page.close();
  }
}finally{
  await mkdir('test-results',{recursive:true});await writeFile('test-results/site-probe.json',JSON.stringify({date:new Date().toISOString(),browser:browser.version(),scope:'Fresh anonymous headless context; no extension installed; muted standard media API only; not extension/service or audible acceptance',results},null,2));await browser.close();
}
