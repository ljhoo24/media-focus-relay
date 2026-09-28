import { describe, it, expect } from 'vitest';
import { initial, reduce, reasons } from '../../src/core/reducer';
import type { State, Media, Event } from '../../src/shared/types';
const media = (tab: number, kind: Media['kind'] = 'vod', extra: Partial<Media> = {}): Media => ({ tab, document: 'doc'+tab, session: 's'+tab, element: 'e'+tab, window: 1, sequence: 1, kind, playing: true, ready: true, ended: false, hold: false, receipt: null, evidence: 'fixture', blocked: false, conflict: false, ...extra });
const step = (s: State, e: Event) => reduce(s, e, 100).state;
const add = (s: State, m: Media) => step(s, {type:'snapshot',media:m});
function choose(s: State, tab: number) { s = step(s, {type:'select',tab}); const epoch = s.epoch; s = step(s,{type:'prepared',tab,epoch,ok:true}); if(s.candidate) s=step(s,{type:'suppressed',tab:s.owner!,epoch,ok:true}); return s; }
describe('playback owner is separate from browser focus', () => {
  for (const kind of ['vod','live'] as const) it(`${kind}: search / Alt+Tab keep owner (F01 F02 F12)`, () => {
    let s=choose(add(initial(),media(1,kind)),1); s=step(s,{type:'focus',tab:9,browserFocused:true}); s=step(s,{type:'focus',tab:null,browserFocused:false}); expect(s.owner).toBe(1); expect(reasons(s,1)).toEqual([]);
  });
  it('background autoplay cannot steal (F07 F08)',()=>{let s=choose(add(initial(),media(1)),1);s=add(s,media(2,'live'));expect(s.owner).toBe(1);expect(s.candidate).toBeNull();expect(reasons(s,2)).toContain('nonOwner');});
  it('manual pause visit does not select (M01)',()=>{let s=choose(add(initial(),media(1)),1);s=add(s,media(2,'vod',{playing:false,hold:true}));s=step(s,{type:'focus',tab:2,browserFocused:true});expect(s.owner).toBe(1);expect(s.candidate).toBeNull();});
  it('loading candidate and failure keep previous owner (F09 F10)',()=>{let s=choose(add(initial(),media(1)),1);s=add(s,media(2,'vod',{ready:false}));s=step(s,{type:'focus',tab:2,browserFocused:true});expect(s.owner).toBe(1);s=step(s,{type:'prepared',tab:2,epoch:s.epoch,ok:false});expect(s.owner).toBe(1);expect(s.history).toEqual([]);});
  it('stale ACK cannot commit after newer focus (R01)',()=>{let s=choose(add(initial(),media(1)),1);s=add(add(s,media(2)),media(3));s=step(s,{type:'focus',tab:2,browserFocused:true});const stale=s.epoch;s=step(s,{type:'focus',tab:3,browserFocused:true});s=step(s,{type:'prepared',tab:2,epoch:stale,ok:true});expect(s.candidate?.tab).toBe(3);expect(s.owner).toBe(1);});
  it('history stack close restores, never focuses (H01 H02)',()=>{let s=choose(add(add(add(initial(),media(1)),media(2)),media(3)),1);s=choose(s,2);s=choose(s,3);s=step(s,{type:'focus',tab:9,browserFocused:true});s=step(s,{type:'remove',tab:3,closed:true});expect(s.candidate?.tab).toBe(2);expect(s.focused).toBe(9);s=step(s,{type:'prepared',tab:2,epoch:s.epoch,ok:true});s=step(s,{type:'remove',tab:2,closed:true});expect(s.candidate?.tab).toBe(1);});
  it('close option OFF and navigation do not restore (H03 H07)',()=>{for(const closed of [true,false]){let s=choose(add(add(initial(),media(1)),media(2)),1);s=choose(s,2);s=step(s,{type:'settings',settings:{restoreOnClose:false}});s=step(s,{type:'remove',tab:2,closed});expect(s.candidate).toBeNull();}});
  it('owner paused or ended reserves owner (H05)',()=>{let s=choose(add(initial(),media(1)),1);s=add(s,media(1,'vod',{sequence:2,playing:false,ended:true,hold:true}));expect(s.owner).toBe(1);expect(s.candidate).toBeNull();});
  it('blur reason composes with nonOwner (R15)',()=>{let s=choose(add(add(initial(),media(1)),media(2)),1);s=step(s,{type:'settings',settings:{muteWhenChromeUnfocused:true}});expect(reasons(s,2)).toEqual(['nonOwner','browserBlur']);s=step(s,{type:'focus',tab:9,browserFocused:true});expect(reasons(s,2)).toEqual(['nonOwner']);});
  it('OFF clears receipts and never emits resume (R11)',()=>{let s=add(initial(),media(1,'vod',{playing:false,receipt:'r'}));const r=reduce(s,{type:'settings',settings:{enabled:false}});expect(r.effects).toEqual([]);expect(r.state.media[1].receipt).toBeNull();});
  it('old sequences, invalid history, manual hold, conflict (R04 M03 M06)',()=>{let s=add(initial(),media(1));s=add(s,media(1,'vod',{sequence:0,hold:true}));expect(s.media[1].hold).toBe(false);s=step(s,{type:'hold',tab:1});s=step(s,{type:'select',tab:1});expect(s.candidate).toBeNull();s=step(s,{type:'conflict',tab:1});expect(reasons(s,1)).toEqual([]);});
  it('new selected media wins over older history after close (R02)',()=>{let s=choose(add(add(add(initial(),media(1)),media(2)),media(3)),1);s=choose(s,2);s.focused=3;s.browserFocused=true;s=step(s,{type:'remove',tab:2,closed:true});expect(s.candidate?.tab).toBe(3);});
  it('session changes invalidate history and manual kind override (R04)',()=>{let s=choose(add(add(initial(),media(1)),media(2)),1);s=step(s,{type:'override',tab:1,kind:'live'});s=choose(s,2);s=add(s,media(1,'unknown',{sequence:2,session:'new',element:'new'}));expect(s.history).not.toContain(1);expect(s.media[1].override).toBeUndefined();});
  it('expired candidate cannot suppress existing owner later (R16)',()=>{let s=choose(add(add(initial(),media(1)),media(2)),1);s=step(s,{type:'select',tab:2});const epoch=s.epoch;s=step(s,{type:'expire',now:10000});s=step(s,{type:'prepared',tab:2,epoch,ok:true});expect(s.owner).toBe(1);expect(s.candidate).toBeNull();});
  it('replacement player cannot inherit a prepared handoff',()=>{
    let s=choose(add(add(initial(),media(1)),media(2)),1);
    s=step(s,{type:'select',tab:2});const epoch=s.epoch;
    s=step(s,{type:'prepared',tab:2,epoch,ok:true});
    s=add(s,media(2,'vod',{sequence:2,element:'replacement',playing:false,ready:false}));
    s=step(s,{type:'suppressed',tab:1,epoch,ok:true});
    expect(s.owner).toBe(1);expect(s.candidate).toBeNull();
  });
  it('a candidate that stops buffering readiness cannot commit a handoff',()=>{
    let s=choose(add(add(initial(),media(1)),media(2)),1);
    s=step(s,{type:'select',tab:2});const epoch=s.epoch;
    s=step(s,{type:'prepared',tab:2,epoch,ok:true});
    s=add(s,media(2,'vod',{sequence:2,ready:false}));
    s=step(s,{type:'suppressed',tab:1,epoch,ok:true});
    expect(s.owner).toBe(1);
  });
});
