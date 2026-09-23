import { discover } from './adapters';
import { MediaController } from './controller';
import type { Command } from '../shared/types';
const root=globalThis as typeof globalThis & { __mediaFocusRelay?: boolean };
if(!root.__mediaFocusRelay){root.__mediaFocusRelay=true;start();}
function start(){
  let controller:MediaController|null=null, timer:ReturnType<typeof setTimeout>|undefined, last='',sequence=0;
  const send=(force=false)=>{
    const snapshot=controller?.snapshot()??null;
    const key=JSON.stringify(snapshot?{...snapshot,sequence:0}:null);
    if(!force&&key===last)return;last=key;
    if(snapshot)snapshot.sequence=++sequence;
    void chrome.runtime.sendMessage({v:1,type:'SNAPSHOT',snapshot}).catch(()=>{});
  };
  const scan=()=>{
    timer=undefined;const target=discover(document,location.href);
    if(!target){controller?.dispose();controller=null;send();return;}
    if(controller?.video!==target.video||controller.session!==target.session){
      const previous=controller?.session===target.session&&controller.kind!=='unknown'?{kind:controller.kind,evidence:controller.evidence}:null;
      controller?.dispose();controller=new MediaController(target.video,target.session,crypto.randomUUID(),previous?.kind??target.kind,previous?.evidence??target.evidence,()=>schedule());
    }
    else if(controller.kind==='unknown'){controller.kind=target.kind;controller.evidence=target.evidence;}
    send();
  };
  const schedule=()=>{if(!timer)timer=setTimeout(scan,80);};
  new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'?r.target instanceof Element&&r.target.matches('meta[itemprop],.ytp-time-display'): [...r.addedNodes,...r.removedNodes].some(n=>n instanceof Element&&(n.matches('video,meta')||!!n.querySelector('video,meta')))))schedule();}).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['content','class']});
  document.addEventListener('pointerdown',e=>{if(controller&&e.target instanceof Element&&controller.video.parentElement?.parentElement?.contains(e.target))controller.userInput();},true);
  document.addEventListener('keydown',e=>{if([' ','k','MediaPlayPause','MediaStop'].includes(e.key)&&!(e.target instanceof Element&&e.target.closest('input,textarea,[contenteditable]')))controller?.userInput();},true);
  window.addEventListener('popstate',schedule);document.addEventListener('visibilitychange',schedule);
  chrome.runtime.onMessage.addListener((message:Command|{type:'SCAN'},sender,reply)=>{
    if(sender.id!==chrome.runtime.id)return;
    if(message.type==='SCAN'){scan();send(true);reply({ok:true});return;}
    if(message.type!=='COMMAND'||message.v!==1)return;
    scan();if(!controller){reply({ok:false,error:'no-primary-player'});return;}
    void controller.command(message).then(result=>{if(result.snapshot)result.snapshot.sequence=++sequence;reply(result);send(true);});return true;
  });
  scan();
}
