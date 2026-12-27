import { initial, reduce, reasons, effectiveKind, recoverable } from '../core/reducer';
import type { State, Lease, Event, Effect, Media, Snapshot, Command, Result, Reason } from '../shared/types';
import { ownsMute } from './lease';
import { isSnapshot } from '../shared/validation';
export class Coordinator {
  state:State=initial(); leases:Record<number,Lease>={}; generation=crypto.randomUUID();
  logs:{time:number;event:string;tab?:number;epoch:number}[]=[];
  private queue=Promise.resolve(); private writes=Promise.resolve();
  private tabQueues=new Map<number,Promise<unknown>>(); private syncing=new Set<number>(); private dirty=new Set<number>();
  private early=new Set<number>(); private fault=false;
  private effectsRunning=new Set<string>();
  constructor(private api:typeof chrome=chrome){}
  async restore(){
    const [session,local]=await Promise.all([this.api.storage.session.get('runtime'),this.api.storage.local.get('settings')]);
    const r=session.runtime as {state:State;leases:Record<number,Lease>;generation:ReturnType<typeof crypto.randomUUID>;logs:{time:number;event:string;tab?:number;epoch:number}[]}|undefined;
    if(r?.state?.version===1){this.state=r.state;this.leases=r.leases??{};this.generation=r.generation;this.logs=r.logs??[];this.state.epoch++;this.state.candidate=null;}
    if(local.settings)Object.assign(this.state.settings,local.settings);
    // An old port cannot grant playback priority after a worker restart.
    this.state.desktop=false;
  }
  private log(event:string,tab?:number){if(this.state.settings.debug)this.logs=[...this.logs,{time:Date.now(),event,tab,epoch:this.state.epoch}].slice(-100);}
  persist(){
    const runtime=structuredClone({state:this.state,leases:this.leases,generation:this.generation,logs:this.logs});
    const task=this.writes.then(()=>this.api.storage.session.set({runtime}));
    this.writes=task.catch(()=>{this.fault=true;this.state.errors[-1]='저장 실패 · 자동 제어 중단';});return task;
  }
  dispatch(event:Event):Promise<void>{
    const task=this.queue.then(async()=>{
      if(this.fault)return;
      const result=reduce(this.state,event);this.state=result.state;this.log(event.type,'tab' in event?event.tab??undefined:undefined);
      await this.persist();
      if(event.type==='settings')await this.api.storage.local.set({settings:this.state.settings});
      for(const effect of result.effects)void this.effect(effect);
      for(const tab of new Set([...Object.keys(this.state.media),...Object.keys(this.leases)].map(Number)))this.reconcile(tab);
    });
    this.queue=task.catch(()=>{this.fault=true;this.state.errors[-1]='상태 저장 실패 · 자동 제어 중단';});return task;
  }
  private perTab<T>(tab:number,work:()=>Promise<T>):Promise<T>{
    const task=(this.tabQueues.get(tab)??Promise.resolve()).catch(()=>{}).then(work);
    this.tabQueues.set(tab,task);void task.finally(()=>{if(this.tabQueues.get(tab)===task)this.tabQueues.delete(tab);}).catch(()=>{});return task;
  }
  async guardEarly(tab:number){
    if(!this.state.settings.enabled||this.state.owner===tab||this.state.media[tab]?.conflict)return;
    this.early.add(tab);try{await this.perTab(tab,()=>this.mute(tab,['transitionGuard']));}catch{this.state.errors[tab]='초기 음소거 실패';}
  }
  clearEarly(tab:number){this.early.delete(tab);this.reconcile(tab);}
  private async mute(tab:number,wanted:Reason[]):Promise<boolean>{
    if(this.fault)return false;
    const current=await this.api.tabs.get(tab);if(current.incognito)return false;
    let lease=this.leases[tab];
    if(lease?.conflict)return wanted.length===0;
    if(wanted.length){
      if(!lease){lease={originalMuted:!!current.mutedInfo?.muted,changed:false,reasons:[],conflict:false};this.leases[tab]=lease;}
      lease.reasons=wanted;
      if(lease.changed&&!ownsMute(lease,current.mutedInfo,this.api.runtime.id)){
        lease.conflict=true;this.state.errors[tab]='외부 음소거 변경 · 제어 양보';await this.persist();void this.dispatch({type:'conflict',tab});return false;
      }
      if(!current.mutedInfo?.muted){
        lease.changed=true;await this.persist(); // Write intent before the external effect.
        const updated=await this.api.tabs.update(tab,{muted:true});
        if(!updated?.mutedInfo?.muted)return false;
      }
      await this.persist();return true;
    }
    if(lease){
      lease.reasons=[];
      if(ownsMute(lease,current.mutedInfo,this.api.runtime.id)&&!lease.originalMuted){await this.persist();await this.api.tabs.update(tab,{muted:false});}
      delete this.leases[tab];await this.persist();
    }
    return true;
  }
  async observeMute(tab:number,info:chrome.tabs.MutedInfo){
    if(info.reason==='extension'&&info.extensionId===this.api.runtime.id)return;
    if(!this.leases[tab]&&!this.state.media[tab])return;
    const lease=this.leases[tab];if(lease){lease.changed=false;lease.conflict=true;}
    if(info.reason==='user'&&!info.muted&&this.state.media[tab]){
      delete this.leases[tab];
      if(!recoverable({...this.state.media[tab],conflict:false})){await this.dispatch({type:'conflict',tab});return;}
      await this.dispatch({type:'reclaim',tab});await this.dispatch({type:'select',tab});
    }else if(info.reason==='user'&&info.muted){
      this.leases[tab]={originalMuted:true,changed:false,reasons:reasons(this.state,tab),conflict:false};await this.persist();
    }else await this.dispatch({type:'conflict',tab});
  }
  async receive(tab:number,document:string,window:number,snapshot:Snapshot){
    this.early.delete(tab);
    await this.dispatch({type:'snapshot',media:{...snapshot,tab,document,window,conflict:false}});
  }
  private async command(m:Media,action:Command['action'],epoch:number):Promise<Result>{
    const c:Command={v:1,type:'COMMAND',action,generation:this.generation,epoch,operation:crypto.randomUUID(),session:m.session,element:m.element,receipt:m.receipt};
    try {
      const tab=await this.api.tabs.get(m.tab);if(tab.discarded||tab.frozen)return {ok:false,error:'discarded-or-frozen'};
      const r:Result=await Promise.race([this.api.tabs.sendMessage(m.tab,c,{documentId:m.document}),new Promise<Result>(resolve=>setTimeout(()=>resolve({ok:false,error:'command-timeout'}),5000))]);
      const current=this.state.media[m.tab];
      if(current?.document!==m.document||current.session!==m.session||current.element!==m.element)return {ok:false,error:'target-replaced'};
      if(r?.snapshot&&isSnapshot(r.snapshot)&&r.snapshot.session===m.session&&r.snapshot.element===m.element)await this.receive(m.tab,m.document,m.window,r.snapshot);
      return r??{ok:false,error:'empty-response'};
    }catch{return {ok:false,error:'content-unavailable'};}
  }
  private valid(effect:Effect){return this.state.settings.enabled&&this.state.candidate?.epoch===effect.epoch&&!this.fault;}
  private async effect(e:Effect){
    const key=`${e.type}:${e.tab}:${e.epoch}`;
    if(this.effectsRunning.has(key))return;this.effectsRunning.add(key);
    if(e.type==='prepare')setTimeout(()=>void this.dispatch({type:'expire',now:Date.now()}),8100);
    try {
      if(e.type==='prepare'){
        const result=await this.perTab(e.tab,async()=>{
          if(!this.valid(e))return {ok:false,error:'cancelled'};
          if(!await this.mute(e.tab,['transitionGuard',...reasons(this.state,e.tab)]))return {ok:false,error:'guard-failed'};
          let m=this.state.media[e.tab];if(!m)return {ok:false,error:'missing'};
          const probe=await this.command(m,'PROBE',e.epoch);m=this.state.media[e.tab];
          if(!this.valid(e)||!probe.ok||!m||m.hold||m.ended||m.conflict)return {ok:false,error:probe.error??'manual-hold'};
          if(!m.playing&&m.receipt){const resumed=await this.command(m,'RESUME',e.epoch);if(!resumed.ok)return resumed;}
          m=this.state.media[e.tab];
          // Loading is event-driven: don't block the reducer or wait on network readiness.
          if(!m?.ready||!m.playing)return {ok:false,error:'loading'};
          return {ok:true};
        });
        if(result.error==='loading')return; // Next ready snapshot retries this phase.
        await this.dispatch({type:'prepared',tab:e.tab,epoch:e.epoch,ok:result.ok,error:result.error});
      }else{
        const ok=await this.perTab(e.tab,async()=>{
          if(!this.valid(e))return false;
          if(!await this.mute(e.tab,['transitionGuard']))return false;
          // Focus, settings, or the target player may have changed during tabs.update.
          if(!this.valid(e))return false;
          const m=this.state.media[e.tab];
          if(m&&effectiveKind(m)==='vod'&&m.playing){const r=await this.command(m,'PAUSE',e.epoch);if(!r.ok)this.state.errors[e.tab]='정지 실패 · 음소거 대체';}
          return this.valid(e);
        });
        await this.dispatch({type:'suppressed',tab:e.tab,epoch:e.epoch,ok});
      }
    }catch{await this.dispatch({type:e.type==='prepare'?'prepared':'suppressed',tab:e.tab,epoch:e.epoch,ok:false,error:'tab-effect-failed'});}
    finally{this.effectsRunning.delete(key);this.reconcile(e.tab);}
  }
  retryCandidate(){const c=this.state.candidate;if(c?.phase==='prepare'&&this.state.media[c.tab]?.ready&&this.state.media[c.tab]?.playing)void this.effect({type:'prepare',tab:c.tab,epoch:c.epoch});}
  reconcile(tab:number){
    this.dirty.add(tab);if(this.syncing.has(tab))return;this.syncing.add(tab);
    void this.perTab(tab,async()=>{
      // Coalesce all state changes during an in-flight tabs.update; recompute on completion.
      let passes=0;
      while(passes++<5&&this.dirty.delete(tab)&&!this.fault){
        const s=this.state,m=s.media[tab];
        const desired=m?reasons(s,tab):this.early.has(tab)&&s.settings.enabled?['transitionGuard' as const]:[];
        if(s.candidate?.phase==='suppress'&&s.owner===tab)desired.push('transitionGuard');
        const ok=await this.mute(tab,desired);
        if(this.state!==s){this.dirty.add(tab);continue;}
        if(!ok||!m||m.conflict)continue;
        if(!s.settings.enabled){if(m.receipt)await this.command(m,'RESET',s.epoch);continue;}
        if(s.candidate?.tab===tab||(s.desktop&&m.hold))continue;
        if((s.desktop||s.owner!==tab)&&effectiveKind(m)==='vod'&&m.playing){
          const r=await this.command(m,'PAUSE',s.epoch);if(!r.ok){this.state.errors[tab]='정지 실패 · 음소거 대체';this.dirty.delete(tab);}
        } else if(!s.desktop&&s.owner===tab&&s.candidate?.phase!=='suppress'&&m.receipt&&!m.hold&&!m.blocked){await this.command(m,'RESUME',s.epoch);}
      }
    }).catch(()=>{this.dirty.delete(tab);if(this.state.media[tab])this.state.errors[tab]='탭 접근 불가 · 재개 필요';}).finally(()=>{this.syncing.delete(tab);if(this.dirty.has(tab)&&!this.fault)this.reconcile(tab);});
  }
  async hold(tab:number){await this.dispatch({type:'hold',tab});const m=this.state.media[tab];if(m)await this.command(m,'HOLD',this.state.epoch);}
  async setEnabled(enabled:boolean){
    await this.dispatch({type:'settings',settings:{enabled}});
    if(!enabled){this.early.clear();for(const m of Object.values(this.state.media))await this.command(m,'RESET',this.state.epoch);for(const tab of Object.keys(this.leases).map(Number))this.reconcile(tab);}
  }
  async reclaim(tab:number){
    await this.perTab(tab,async()=>{
      const current=await this.api.tabs.get(tab);
      // Keep our original state when we still own this mute; otherwise the
      // next guard would mistake our own mute for a preexisting user mute.
      if(!ownsMute(this.leases[tab],current.mutedInfo,this.api.runtime.id))delete this.leases[tab];
      await this.dispatch({type:'reclaim',tab});
    });
  }
  async forget(tab:number,closed:boolean){this.early.delete(tab);await this.dispatch({type:'remove',tab,closed});if(closed){delete this.leases[tab];await this.persist();}}
  async probeAll(){
    for(const m of Object.values(this.state.media)){
      const r=await this.command(m,'PROBE',this.state.epoch);
      if(!r.ok){await this.dispatch({type:'hold',tab:m.tab});this.state.errors[m.tab]='세션 재확인 실패 · 수동 재개 필요';}
    }
  }
}
