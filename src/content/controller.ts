import type { Command, Kind, Result, Snapshot } from '../shared/types';
export class MediaController {
  private inputUntil=0;
  private userPlay=false;
  receipt: string|null=null; hold=false; blocked=false; sequence=0;
  private epoch=-1; private generation=''; private ownPause=false; private ownPlay=false;
  private cache=new Map<string,Promise<Result>>(); private abort=new AbortController();
  constructor(readonly video: HTMLVideoElement, readonly session: string, readonly element: string, public kind: Kind, public evidence: string, private changed: () => void) {
    const options={signal:this.abort.signal};
    const markInput=()=>{if(video.paused)this.inputUntil=performance.now()+1500;};
    document.addEventListener('pointerdown',e=>{
      if(e.isTrusted&&e.target instanceof Element&&video.parentElement?.parentElement?.contains(e.target))markInput();
    },{...options,capture:true});
    document.addEventListener('keydown',e=>{
      if(e.isTrusted&&[' ','k','MediaPlayPause'].includes(e.key)&&
         !(e.target instanceof Element&&e.target.closest('input,textarea,[contenteditable]')))markInput();
    },{...options,capture:true});
    video.addEventListener('pause',()=>{if(this.ownPause) this.ownPause=false; else {this.hold=true;this.receipt=null;}this.changed();},options);
    video.addEventListener('play',()=>{
      this.userPlay=!this.ownPlay&&document.hasFocus()&&performance.now()<this.inputUntil;
      this.inputUntil=0;
      if(!this.ownPlay){this.hold=false;this.receipt=null;this.blocked=false;}this.changed();},options);
    for(const name of ['playing','loadedmetadata','canplay','waiting','ended','volumechange','durationchange','error']) video.addEventListener(name,()=>this.changed(),options);
    video.addEventListener('emptied',()=>{this.receipt=null;this.hold=true;this.changed();},options);
  }
  dispose(){this.receipt=null;this.epoch=Number.MAX_SAFE_INTEGER;this.abort.abort();}
  userInput(){ if(this.video.paused && this.receipt){ this.hold=true;this.receipt=null;this.changed(); } }
  snapshot(): Snapshot {
    const v=this.video, userPlay=this.userPlay;
    this.userPlay=false;
    return {...(userPlay&&!v.paused?{userPlay:true}:{}),session:this.session,element:this.element,sequence:++this.sequence,kind:this.kind,playing:!v.paused&&!v.ended,ready:v.readyState>=3&&!v.error,ended:v.ended,hold:this.hold,receipt:this.receipt,evidence:this.evidence,blocked:this.blocked};}
  command(c: Command): Promise<Result> {
    if(c.session!==this.session || c.element!==this.element || !this.video.isConnected) return Promise.resolve({ok:false,error:'target-mismatch'});
    if(this.generation!==c.generation){this.generation=c.generation;this.epoch=-1;this.cache.clear();this.receipt=null;}
    if(c.epoch<this.epoch) return Promise.resolve({ok:false,error:'stale-epoch'});
    this.epoch=c.epoch;
    const cached=this.cache.get(c.operation);if(cached)return cached;
    const result=this.execute(c);this.cache.set(c.operation,result);if(this.cache.size>50)this.cache.delete(this.cache.keys().next().value!);return result;
  }
  private async execute(c:Command):Promise<Result>{
    const v=this.video;
    if(c.action==='HOLD'){this.hold=true;this.receipt=null;}
    if(c.action==='RESET'){this.receipt=null;this.hold=v.paused;this.blocked=false;}
    if(c.action==='PAUSE'){
      if(!v.paused&&!v.ended){
        this.ownPause=true;
        try{v.pause();}catch{this.ownPause=false;return {ok:false,error:'pause-failed',snapshot:this.snapshot()};}
        if(!v.paused){this.ownPause=false;return {ok:false,error:'pause-unconfirmed',snapshot:this.snapshot()};}
        // Suppressing a playing tab must not undo an explicit resume hold.
        this.receipt=this.hold||this.blocked?null:c.operation;
      }
    }
    if(c.action==='RESUME'){
      if(this.hold||v.ended||!this.receipt||this.receipt!==c.receipt)return {ok:false,error:'invalid-receipt',snapshot:this.snapshot()};
      this.ownPlay=true;
      try {
        const playing=v.play();
        // A timed-out play promise can still settle later. Never let it escape a newer hold.
        void playing.then(()=>{if(this.blocked||c.epoch!==this.epoch||this.hold||!v.isConnected){this.ownPause=true;v.pause();}}).catch(()=>{});
        await Promise.race([playing,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('play-timeout')),4000))]);
        if(c.epoch!==this.epoch||!v.isConnected||this.hold){this.ownPause=true;v.pause();this.receipt=null;return {ok:false,error:'resume-cancelled',snapshot:this.snapshot()};}
        this.receipt=null;this.blocked=false;
      }catch{this.blocked=true;this.hold=true;this.receipt=null;return {ok:false,error:'play-blocked',snapshot:this.snapshot()};}
      finally{this.ownPlay=false;}
    }
    return {ok:true,snapshot:this.snapshot()};
  }
}
