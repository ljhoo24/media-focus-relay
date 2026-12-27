import type { Coordinator } from './coordinator';

// The browser sends an opaque playback token back only for an explicit
// handoff. A tab ID, URL, or file path never leaves its owning process.
export class DesktopLink {
  private port?: chrome.runtime.Port;
  private token?: string;
  private transfer?: {tab:number; document:string; session:string; element:string};
  private releaseTimer?: ReturnType<typeof setTimeout>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  status='연동 꺼짐';

  constructor(private coordinator:Coordinator){}

  private get enabled(){
    const {enabled,desktopLink}=this.coordinator.state.settings;
    return enabled&&desktopLink;
  }

  private async release(restore:boolean){
    clearTimeout(this.releaseTimer);
    this.token=undefined;
    const state=this.coordinator.state;
    const t=restore?this.transfer:undefined;
    this.transfer=undefined;
    const m=t&&this.coordinator.state.media[t.tab];
    const take=t&&m&&m.document===t.document&&m.session===t.session&&m.element===t.element ? t.tab : undefined;
    if(state.desktop&&state.owner!==null&&take===undefined&&
       (!restore||!state.settings.restoreOnClose)&&state.media[state.owner]?.receipt){
      // Clear the receipt on the actual element as well as in session storage.
      await this.coordinator.hold(state.owner);
    }
    if(!this.token)await this.coordinator.dispatch({type:'desktop',playing:false,restore,take});
  }

  private failed(){
    this.status='연결 실패 · 호스트 등록과 연동 권한을 확인하세요.';
    this.port=undefined;
    void this.release(false).catch(()=>{});
    clearTimeout(this.retryTimer);
    if(this.enabled)this.retryTimer=setTimeout(()=>this.update(),15000);
  }

  update(){
    clearTimeout(this.retryTimer);
    if(!this.enabled){
      this.status='연동 꺼짐';
      const old=this.port;
      this.port=undefined;
      old?.disconnect();
      if(old||this.coordinator.state.desktop)void this.release(false).catch(()=>{});
      return;
    }
    if(this.port)return;
    this.status='호스트 연결 중';
    try{
      const port=chrome.runtime.connectNative('com.custommedia.videoplayer');
      this.port=port;
      port.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if(this.port===port)this.failed();
      });
      port.onMessage.addListener(msg=>{
        if(this.port!==port||!this.enabled||msg?.v!==1||typeof msg.playing!=='boolean')return;
        clearTimeout(this.releaseTimer);
        if(msg.playing&&typeof msg.token==='string'&&/^[0-9a-f-]{36}$/i.test(msg.token)){
          this.status='VideoPlayer에서 재생 중';
          this.transfer=undefined;
          this.token=msg.token;
          void this.coordinator.dispatch({type:'desktop',playing:true}).catch(()=>{});
        }else if(!msg.playing){
          this.status=msg.loaded?'VideoPlayer 일시정지 · 탭에서 직접 재생하면 전환됩니다.':'호스트 연결됨 · 플레이어 대기 중';
          this.token=undefined;
          // A sleep timer or a manual pause must not start a browser video.
          if(msg.loaded&&!this.transfer)return;
          if(this.coordinator.state.desktop||this.transfer)
            this.releaseTimer=setTimeout(()=>void this.release(true).catch(()=>{}),this.transfer?0:750);
        }
      });
    }catch{this.failed();}
  }

  take(tab:number){
    const m=this.coordinator.state.media[tab];
    if(!this.enabled||!this.port||!this.coordinator.state.desktop||!m||m.conflict||m.ended||m.hold||(!m.playing&&!m.receipt))return;
    this.transfer={tab,document:m.document,session:m.session,element:m.element};
    if(!this.token){void this.release(true).catch(()=>{});return;}
    try{this.port.postMessage({v:1,pause:true,token:this.token});}
    catch{this.failed();}
  }
}
