import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
execFileSync(process.execPath,['scripts/build.mjs','--fixture'],{stdio:'inherit'});
const html=await readFile('tests/fixtures/player.html');
const samples=44100*8,wav=Buffer.alloc(44+samples*2);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(44100,24);wav.writeUInt32LE(88200,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i*2*Math.PI*440/44100)*1000),44+i*2);
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/tone.wav'?'audio/wav':'text/html; charset=utf-8');res.end(req.url==='/tone.wav'?wav:req.url.startsWith('/fixture')?html:'<!doctype html><title>Search fixture</title><h1>검색 · 게시글</h1>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
await mkdir('test-results',{recursive:true});await mkdir('.test-profile',{recursive:true});const profile=await mkdtemp(resolve('.test-profile/run-'));
let context;const results=[];
async function waitFor(fn,label){const until=Date.now()+12000;let last;while(Date.now()<until){last=await fn();if(last)return;await new Promise(r=>setTimeout(r,100));}throw new Error(`Timeout: ${label} (${JSON.stringify(last)})`);}
try{
  const extension=resolve('.test-dist');
  context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
  let worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');const extensionId=new URL(worker.url()).host;
  const status=()=>worker.evaluate(async()=> (await chrome.storage.session.get('runtime')).runtime?.state);
  const tabId=page=>page.url().startsWith('chrome-extension:')?page.evaluate(async()=>(await chrome.tabs.getCurrent()).id):worker.evaluate(async url=>(await chrome.tabs.query({})).find(t=>t.url===url)?.id,page.url());
  const activate=async page=>{await worker.evaluate(async id=>{const t=await chrome.tabs.get(id);await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(id,{active:true});},await tabId(page));await page.bringToFront();};
  const open=async(id,kind,autoplay=false,active=false)=>{
    const url=`${base}/fixture?id=${id}&kind=${kind}${autoplay?'&autoplay=1':''}`;
    await worker.evaluate(async({url,active})=>chrome.tabs.create({url,active}),{url,active});
    await waitFor(()=>Promise.resolve(context.pages().some(p=>p.url()===url)),`page ${id}`);const p=context.pages().find(p=>p.url()===url);await p.waitForSelector('video');return p;
  };
  const muted=async page=>worker.evaluate(async id=>(await chrome.tabs.get(id)).mutedInfo.muted,await tabId(page));
  const paused=page=>page.locator('video').evaluate(v=>v.paused);
  const pass=name=>{results.push({name,status:'PASS'});console.log('PASS',name);};
  const first=await open('NEW-FIRST','unknown',true,true);await activate(first);const fid=await tabId(first);
  await waitFor(async()=>(await status())?.owner===fid&&!await muted(first),'new first tab unmuted');
  assert.equal(await paused(first),false);pass('New foreground autoplay releases initial mute without an existing owner');
  await first.close();await waitFor(async()=>(await status())?.owner===null,'first owner closed');
  const a=await open('A','vod',false,true);await activate(a);await a.click('#play');const aid=await tabId(a);
  await waitFor(async()=> (await status())?.owner===aid,'A owner');pass('VOD foreground playback acquires owner');
  const fresh=await open('NEW-WITH-OWNER','unknown',true,true);await activate(fresh);const freshId=await tabId(fresh);
  await waitFor(async()=>(await status())?.owner===freshId&&!await muted(fresh),'new tab takeover unmuted');
  assert.equal(await paused(fresh),false);assert.equal(await paused(a),true);assert.equal(await muted(a),true);
  pass('New foreground autoplay releases initial mute while suppressing the previous owner');
  await activate(a);await waitFor(async()=>(await status())?.owner===aid&&!await muted(a),'A after new tab');await fresh.close();
  const search=await context.newPage();await search.goto(base+'/search');await activate(search);
  await waitFor(async()=> (await status())?.focused===await tabId(search),'search focus');assert.equal((await status()).owner,aid);assert.equal(await paused(a),false);assert.equal(await muted(a),false);pass('F02 search keeps VOD playing and unmuted');
  const b=await open('B','vod',true,false);const bid=await tabId(b);
  await waitFor(async()=>!!(await status())?.media[bid]?.receipt,'background pause receipt');assert.equal((await status()).owner,aid);assert.equal(await paused(b),true);assert.equal(await muted(b),true);pass('F07 background VOD pauses without stealing owner');
  await activate(b);await waitFor(async()=>(await status()).owner===bid,'B takeover');assert.equal(await paused(a),true);assert.equal(await muted(a),true);assert.equal(await paused(b),false);pass('F05 VOD handoff pauses A and resumes B with receipt');
  await activate(a);await waitFor(async()=>(await status()).owner===aid,'A restored');assert.equal(await paused(a),false);assert.equal(await paused(b),true);pass('F05 return resumes only extension-paused media');
  const live=await open('LIVE','live',true,false);const lid=await tabId(live);await waitFor(async()=>await muted(live)&&!await paused(live),'background live playing under guard');assert.equal((await status()).owner,aid);pass('F08 background live stays playing and muted');
  await activate(live);await waitFor(async()=>(await status()).owner===lid,'live owner');await activate(a);await waitFor(async()=>(await status()).owner===aid,'back to A');assert.equal(await paused(live),false);assert.equal(await muted(live),true);pass('F03 F04 live handoff never pauses live');
  await a.click('#pause');await waitFor(async()=> (await status()).media[aid]?.hold,'manual hold');await activate(search);await activate(a);assert.equal(await paused(a),true);assert.equal((await status()).owner,aid);pass('M01 H05 direct pause remains paused without fallback');
  await a.click('#play');await waitFor(async()=>!(await status()).media[aid].hold,'manual play clears hold');
  await activate(b);await waitFor(async()=>(await status()).owner===bid,'B before close');await activate(search);await b.close();await waitFor(async()=>(await status()).owner===aid,'close restores A');assert.equal(await paused(a),false);assert.equal((await status()).focused,await tabId(search));pass('H01 close restores previous owner without activating its tab');
  const options=await context.newPage();await options.goto(`chrome-extension://${extensionId}/options.html`);await options.waitForSelector('#enabled');
  await options.waitForFunction(()=>document.querySelector('#enabled').checked);
  // Enable blur mute via UI, then exercise focus across two real browser windows.
  await options.locator('#muteWhenChromeUnfocused').check();await waitFor(async()=>(await status()).settings.muteWhenChromeUnfocused,'blur setting');
  const second=await worker.evaluate(async url=>{const w=await chrome.windows.create({url,focused:true});return w.id;},base+'/search?window=2');
  await waitFor(async()=>(await status()).focused!==aid,'second window focus');assert.equal((await status()).owner,aid);pass('F13 F14 search in another window keeps global owner');
  await worker.evaluate(async id=>chrome.windows.remove(id),second);await activate(a);
  const replacement=await open('REPLACE','vod',true,false);const rid=await tabId(replacement);await waitFor(async()=>!!(await status()).media[rid]?.receipt,'replace receipt');
  // DOM replacement invalidates the old receipt; navigating to that paused element must not play it.
  await replacement.locator('#replace').evaluate(button=>button.click());await waitFor(async()=>!!(await status()).media[rid]&&!(await status()).media[rid].receipt,'replacement invalidates receipt');
  await activate(replacement);await waitFor(async()=>(await status()).focused===rid,'replacement focus');assert.equal(await paused(replacement),true);assert.equal((await status()).owner,aid);pass('R03 element replacement never reuses previous pause receipt');
  await activate(live);await waitFor(async()=>(await status()).owner===lid,'live for search');await activate(search);await waitFor(async()=>(await status()).focused===await tabId(search),'search after live');assert.equal(await paused(live),false);assert.equal(await muted(live),false);pass('F01 search keeps live playback and sound permission');
  await activate(a);await waitFor(async()=>(await status()).owner===aid,'A before OFF');
  const offVod=await open('OFF-VOD','vod',true,false);const oid=await tabId(offVod);await waitFor(async()=>!!(await status()).media[oid]?.receipt,'OFF VOD receipt');
  // A fresh worker instance must reconstruct the session without starting paused VODs.
  const cdp=await context.newCDPSession(a);await cdp.send('ServiceWorker.enable');await cdp.send('ServiceWorker.stopAllWorkers');
  await options.evaluate(()=>chrome.runtime.sendMessage({v:1,type:'GET_STATUS'}));
  worker=context.serviceWorkers().find(w=>w.url().includes(extensionId))??await context.waitForEvent('serviceworker');
  await waitFor(async()=>(await status())?.owner===aid,'worker owner restore');assert.equal(await paused(offVod),true);pass('R06 actual worker stop and wake preserves owner without mass resume');
  await activate(options);await options.locator('#restoreOnClose').uncheck();await waitFor(async()=>!(await status()).settings.restoreOnClose,'restore option OFF');
  const closeOff=await open('CLOSE-OFF','vod',true,false);const cid=await tabId(closeOff);await waitFor(async()=>!!(await status()).media[cid]?.receipt,'close OFF receipt');await activate(closeOff);await waitFor(async()=>(await status()).owner===cid,'close OFF owner');await activate(search);await closeOff.close();await waitFor(async()=>(await status()).owner===null,'no history restore');assert.equal(await paused(a),true);pass('H03 close option OFF leaves previous VOD paused');
  await activate(a);await waitFor(async()=>(await status()).owner===aid,'manual visit restores A');
  for(const page of [live,a,live,a,live])await activate(page);
  await waitFor(async()=>(await status()).owner===lid,'rapid final selection');assert.equal(await muted(a),true);assert.equal(await paused(a),true);pass('R01 rapid tab changes converge to final viewing selection');
  await activate(a);await waitFor(async()=>(await status()).owner===aid,'A after rapid selection');
  await options.locator('#enabled').uncheck();await waitFor(async()=>!(await status()).settings.enabled,'OFF');await waitFor(async()=>!(await muted(live)),'OFF releases own mute');assert.equal(await paused(live),false);pass('R11 internal OFF releases owned mute');
  assert.equal(await paused(offVod),true);assert.equal(await paused(replacement),true);pass('R11 OFF never resumes paused VODs');
  await options.screenshot({path:'test-results/options.png'});
  const diag=await context.newPage();await diag.goto(`chrome-extension://${extensionId}/diagnostics.html`);await diag.waitForFunction(()=>document.querySelector('#diagnostic')?.textContent?.includes('version'));await diag.screenshot({path:'test-results/diagnostics.png'});pass('UI options and diagnostics render');
  await writeFile('test-results/browser-report.json',JSON.stringify({date:new Date().toISOString(),browser:context.browser()?.version(),profile,results,scope:'Local synthetic fixtures; no service compatibility or acoustic measurement'},null,2));
}catch(error){results.push({name:String(error),status:'FAIL'});if(context){const workers=context.serviceWorkers();if(workers[0])await writeFile('test-results/failure-state.json',JSON.stringify(await workers[0].evaluate(async()=>await chrome.storage.session.get(null)),null,2)).catch(()=>{});}await writeFile('test-results/browser-report.json',JSON.stringify({results},null,2));throw error;}
finally{await context?.close();await new Promise(r=>server.close(r));}
