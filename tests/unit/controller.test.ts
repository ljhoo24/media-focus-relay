// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaController } from '../../src/content/controller';
import type { Command } from '../../src/shared/types';
let v:HTMLVideoElement, c:MediaController, paused:boolean;
const command=(action:Command['action'],extra:Partial<Command>={}):Command=>({v:1,type:'COMMAND',action,generation:'g',epoch:1,operation:crypto.randomUUID(),session:'s',element:'e',...extra});
beforeEach(()=>{
  document.body.innerHTML='<video></video>';v=document.querySelector('video')!;paused=false;
  Object.defineProperties(v,{paused:{get:()=>paused},ended:{get:()=>false},readyState:{get:()=>4}});
  v.pause=vi.fn(()=>{paused=true;queueMicrotask(()=>v.dispatchEvent(new Event('pause')));});
  v.play=vi.fn(async()=>{paused=false;v.dispatchEvent(new Event('play'));});
  c=new MediaController(v,'s','e','vod','fixture',()=>{});
});
describe('receipt-controlled media',()=>{
  it('only actual extension pause makes receipt; resume keeps time/volume/rate',async()=>{
    v.currentTime=31;v.volume=.3;v.playbackRate=1.5;
    const p=await c.command(command('PAUSE',{operation:'r'}));expect(p.ok).toBe(true);expect(c.receipt).toBe('r');
    const r=await c.command(command('RESUME',{receipt:'r',epoch:9}));expect(r.ok).toBe(true);expect(v.play).toHaveBeenCalledTimes(1);expect([v.currentTime,v.volume,v.playbackRate]).toEqual([31,.3,1.5]);
  });
  it('preexisting pause never gets a receipt',async()=>{paused=true;await c.command(command('PAUSE'));expect(c.receipt).toBeNull();expect((await c.command(command('RESUME'))).ok).toBe(false);expect(v.play).not.toHaveBeenCalled();});
  it('direct pause and extra input invalidate receipt',async()=>{await c.command(command('PAUSE'));await Promise.resolve();c.userInput();expect(c.hold).toBe(true);expect(c.receipt).toBeNull();});
  it('unattributed pause is held conservatively',()=>{v.dispatchEvent(new Event('pause'));expect(c.hold).toBe(true);});
  it('replaced elements and wrong sessions reject',async()=>{v.remove();expect((await c.command(command('PAUSE'))).error).toBe('target-mismatch');});
  it('stale commands and duplicate operations do not replay',async()=>{await c.command(command('PAUSE',{operation:'r',epoch:5}));const resume=command('RESUME',{receipt:'r',epoch:6});await c.command(resume);await c.command(resume);expect(v.play).toHaveBeenCalledTimes(1);expect((await c.command(command('PAUSE',{epoch:4}))).error).toBe('stale-epoch');});
  it('autoplay rejection is recorded and not repeatedly forced',async()=>{await c.command(command('PAUSE',{operation:'r'}));v.play=vi.fn().mockRejectedValue(new Error('NotAllowedError'));expect((await c.command(command('RESUME',{receipt:'r'}))).ok).toBe(false);expect(c.blocked).toBe(true);await c.command(command('RESUME',{receipt:'r'}));expect(v.play).toHaveBeenCalledTimes(1);});
  it('pause failure never makes a receipt',async()=>{v.pause=vi.fn();expect((await c.command(command('PAUSE'))).ok).toBe(false);expect(c.receipt).toBeNull();});
  it('OFF clears receipts without play',async()=>{await c.command(command('PAUSE'));await c.command(command('RESET'));expect(c.receipt).toBeNull();expect(v.play).not.toHaveBeenCalled();});
  it('suppression preserves an explicit hold until the user plays',async()=>{
    await c.command(command('HOLD'));
    await c.command(command('PAUSE',{operation:'held-pause'}));
    expect(paused).toBe(true);expect(c.hold).toBe(true);expect(c.receipt).toBeNull();
    expect((await c.command(command('RESUME',{receipt:'held-pause'}))).ok).toBe(false);
    await v.play();expect(c.hold).toBe(false);
  });
  it('late resume is compensated after newer HOLD (R16)',async()=>{await c.command(command('PAUSE',{operation:'r'}));let done!:()=>void;v.play=vi.fn(()=>new Promise<void>(resolve=>{done=()=>{paused=false;resolve();};}));const p=c.command(command('RESUME',{receipt:'r'}));await c.command(command('HOLD',{epoch:2}));done();expect((await p).ok).toBe(false);expect(paused).toBe(true);});
});
