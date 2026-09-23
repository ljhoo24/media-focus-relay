import { describe,it,expect,vi } from 'vitest';
import { Coordinator } from '../../src/background/coordinator';
import type { Media } from '../../src/shared/types';
const settle=async()=>{for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,0));};
function environment(){
  const tabs=new Map<number,chrome.tabs.Tab>();const store:Record<string,unknown>={};let seq=1;
  const media:Media={tab:1,window:1,document:'doc',session:'s',element:'e',sequence:1,kind:'vod',playing:true,ready:true,ended:false,hold:false,receipt:null,blocked:false,evidence:'fixture',conflict:false};
  tabs.set(1,{id:1,windowId:1,incognito:false,mutedInfo:{muted:false}} as chrome.tabs.Tab);
  const commands:string[]=[];
  const api={runtime:{id:'self'},storage:{session:{get:vi.fn(async()=>structuredClone(store)),set:vi.fn(async(v:object)=>Object.assign(store,structuredClone(v)))},local:{get:vi.fn(async()=>({})),set:vi.fn(async()=>{})}},tabs:{get:vi.fn(async(id:number)=>{const t=tabs.get(id);if(!t)throw Error('closed');return structuredClone(t);}),update:vi.fn(async(id:number,p:{muted:boolean})=>{const t=tabs.get(id)!;t.mutedInfo={muted:p.muted,reason:'extension',extensionId:'self'};return structuredClone(t);}),sendMessage:vi.fn(async(_id:number,c:{action:string;operation:string})=>{commands.push(c.action);if(c.action==='PAUSE'){media.playing=false;media.receipt=c.operation;}if(c.action==='RESUME'){media.playing=true;media.receipt=null;}if(c.action==='RESET')media.receipt=null;return {ok:true,snapshot:{...media,sequence:++seq}};})}} as unknown as typeof chrome;
  return {tabs,store,media,api,commands};
}
describe('Chrome effects and worker recovery',()=>{
  it('VOD suppression creates pause receipt while live/unknown never receive pause',async()=>{
    for(const kind of ['vod','live','unknown'] as const){const e=environment();e.media.kind=kind;const c=new Coordinator(e.api);await c.receive(1,'doc',1,e.media);await settle();expect(e.tabs.get(1)!.mutedInfo!.muted).toBe(true);expect(e.commands.includes('PAUSE')).toBe(kind==='vod');}
  });
  it('original user mute survives internal OFF',async()=>{const e=environment();e.tabs.get(1)!.mutedInfo={muted:true,reason:'user'};const c=new Coordinator(e.api);e.media.kind='live';await c.receive(1,'doc',1,e.media);await settle();await c.setEnabled(false);await settle();expect(e.tabs.get(1)!.mutedInfo!.muted).toBe(true);expect(e.api.tabs.update).not.toHaveBeenCalled();});
  it('external mute conflicts yield without toggle loop',async()=>{const e=environment();const c=new Coordinator(e.api);e.media.kind='live';await c.receive(1,'doc',1,e.media);await settle();const calls=vi.mocked(e.api.tabs.update).mock.calls.length;e.tabs.get(1)!.mutedInfo={muted:false,reason:'extension',extensionId:'other'};await c.observeMute(1,e.tabs.get(1)!.mutedInfo!);await settle();expect(c.state.media[1].conflict).toBe(true);expect(vi.mocked(e.api.tabs.update).mock.calls.length).toBe(calls);});
  it('worker memory loss restores owner, lease and history from session',async()=>{const e=environment();const c=new Coordinator(e.api);e.media.kind='live';await c.receive(1,'doc',1,e.media);await settle();c.state.owner=1;c.state.history=[2];await c.persist();const restored=new Coordinator(e.api);await restored.restore();expect(restored.state.owner).toBe(1);expect(restored.state.history).toEqual([2]);expect(restored.leases[1].changed).toBe(true);expect(restored.generation).toBe(c.generation);expect(restored.state.candidate).toBeNull();});
  it('session loss does not invent historical ownership',async()=>{const e=environment();const c=new Coordinator(e.api);await c.restore();expect(c.state.owner).toBeNull();expect(c.state.history).toEqual([]);expect(e.commands).toEqual([]);});
  it('storage failure stops effects before mute',async()=>{const e=environment();vi.mocked(e.api.storage.session.set).mockRejectedValue(new Error('quota'));const c=new Coordinator(e.api);await c.receive(1,'doc',1,e.media).catch(()=>{});await settle();expect(e.api.tabs.update).not.toHaveBeenCalled();expect(c.state.errors[-1]).toContain('실패');});
  it('blur removes only blur reason; nonowner stays muted',async()=>{const e=environment();const c=new Coordinator(e.api);e.media.kind='live';await c.receive(1,'doc',1,e.media);await c.dispatch({type:'settings',settings:{muteWhenChromeUnfocused:true}});await settle();expect(c.leases[1].reasons).toContain('browserBlur');await c.dispatch({type:'focus',tab:9,browserFocused:true});await settle();expect(c.leases[1].reasons).toEqual(['nonOwner']);expect(e.tabs.get(1)!.mutedInfo!.muted).toBe(true);});
});
