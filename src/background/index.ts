import { DesktopLink } from './desktop';
import { Coordinator } from './coordinator';
import { route } from '../content/adapters';
import { isSnapshot, isUiSender } from '../shared/validation';
import { defaults } from '../shared/types';
const coordinator=new Coordinator();
const desktop=new DesktopLink(coordinator);
const retired=new Map<number,Set<string>>();
let focusTimer:ReturnType<typeof setTimeout>;
const ready=coordinator.restore().catch(()=>{coordinator.state.settings.enabled=false;coordinator.state.errors[-1]='복원 실패 · 자동 제어 OFF';});
async function focus(){
  const windows=await chrome.windows.getAll({windowTypes:['normal']});const w=windows.find(w=>w.focused&&!w.incognito);
  const [tab]=w?await chrome.tabs.query({active:true,windowId:w.id}):[];
  await coordinator.dispatch({type:'focus',tab:tab?.id??null,browserFocused:!!w});
}
function scheduleFocus(){clearTimeout(focusTimer);focusTimer=setTimeout(()=>{void ready.then(focus).catch(()=>{});},80);}
async function scan(tab:number){try{await chrome.tabs.sendMessage(tab,{type:'SCAN'},{frameId:0});}catch{/* no agent; onInstalled handles existing tabs */}}
chrome.tabs.onActivated.addListener(()=>scheduleFocus());
chrome.windows.onFocusChanged.addListener(()=>scheduleFocus());
chrome.tabs.onAttached.addListener(()=>scheduleFocus());
chrome.tabs.onRemoved.addListener(tab=>{void ready.then(async()=>{await focus();await coordinator.forget(tab,true);retired.delete(tab);}).catch(()=>{});});
chrome.tabs.onReplaced.addListener((added,removed)=>{void ready.then(async()=>{await coordinator.forget(removed,false);await scan(added);}).catch(()=>{});});
chrome.tabs.onCreated.addListener(tab=>{if(tab.id&&!tab.incognito&&route(tab.pendingUrl??tab.url??''))void ready.then(()=>coordinator.guardEarly(tab.id!));});
chrome.tabs.onUpdated.addListener((tab,change,current)=>{
  if(current.incognito)return;
  void ready.then(async()=>{
    if(change.mutedInfo)await coordinator.observeMute(tab,change.mutedInfo);
    if(change.discarded||change.frozen){await coordinator.hold(tab);return;}
    if(change.url||change.status==='loading'){
      const next=route(change.url??current.url??'');const old=coordinator.state.media[tab];
      // A loading event can arrive after the new document's first snapshot.
      // Retire documents only when a replacement document reports below;
      // otherwise we can blacklist the current player until a full reload.
      if(old&&next?.session!==old.session){
        if(!next)await coordinator.forget(tab,false);
        else await coordinator.hold(tab);
      }
      if(next)await coordinator.guardEarly(tab);else coordinator.clearEarly(tab);
      await scan(tab);
    }
    if(change.status==='complete')await scan(tab);
  }).catch(()=>{});
});
chrome.runtime.onMessage.addListener((message:unknown,sender,reply)=>{
  if(!message||typeof message!=='object')return;
  const msg=message as Record<string,unknown>;
  if(msg.v!==1||sender.id!==chrome.runtime.id)return;
  void ready.then(async()=>{
    if(msg.type==='SNAPSHOT'){
      if(sender.frameId!==0||!sender.tab?.id||sender.tab.incognito||!sender.documentId||retired.get(sender.tab.id)?.has(sender.documentId))return {ok:false};
      const tab=await chrome.tabs.get(sender.tab.id);const r=route(tab.url??'');
      if(!r||r.session!==route(sender.url??'')?.session)return {ok:false};
      if(msg.snapshot===null){await coordinator.forget(tab.id!,false);coordinator.clearEarly(tab.id!);return {ok:true};}
      if(!isSnapshot(msg.snapshot)||msg.snapshot.session!==r.session)return {ok:false};
      const old=coordinator.state.media[tab.id!];
      if(old&&old.document!==sender.documentId){const set=retired.get(tab.id!)??new Set();set.add(old.document);retired.set(tab.id!,set);}
      await coordinator.receive(tab.id!,sender.documentId,tab.windowId,msg.snapshot);
      if(msg.snapshot.userPlay===true&&msg.snapshot.playing&&tab.active&&
         (await chrome.windows.get(tab.windowId)).focused){
        const current=coordinator.state.media[tab.id!];
        if(current?.document===sender.documentId&&current.session===msg.snapshot.session&&
           current.element===msg.snapshot.element&&(!old||old.document!==sender.documentId||old.sequence<msg.snapshot.sequence))
          desktop.take(tab.id!);
      }
      coordinator.retryCandidate();return {ok:true};
    }
    if(!isUiSender(sender,chrome.runtime.id))return {ok:false,error:'forbidden'};
    const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});const tab=active?.id;
    switch(msg.type){
      case 'GET_STATUS':return {ok:true,state:coordinator.state,desktopStatus:desktop.status,leases:coordinator.leases,logs:coordinator.logs,activeTab:tab};
      case 'SET_ENABLED':if(typeof msg.enabled==='boolean')await coordinator.setEnabled(msg.enabled);desktop.update();break;
      case 'SETTINGS':{
        const input=msg.settings as Record<string,unknown>|undefined;const settings:Record<string,boolean>={};
        for(const key of Object.keys(defaults))if(key!=='enabled'&&typeof input?.[key]==='boolean')settings[key]=input[key] as boolean;
        await coordinator.dispatch({type:'settings',settings});desktop.update();break;
      }
      case 'SELECT':if(tab!==undefined){
        if(coordinator.state.desktop)desktop.take(tab);
        else await coordinator.dispatch({type:'select',tab});
      }break;
      case 'HOLD':if(tab!==undefined)await coordinator.hold(tab);break;
      case 'RECLAIM':if(tab!==undefined)await coordinator.reclaim(tab);break;
      case 'OVERRIDE':if(tab!==undefined&&['auto','vod','live','unknown'].includes(msg.kind as string))await coordinator.dispatch({type:'override',tab,kind:msg.kind as 'auto'|'vod'|'live'|'unknown'});break;
      default:return {ok:false,error:'unsupported-command'};
    }
    return {ok:true};
  }).then(reply).catch(()=>reply({ok:false,error:'request-failed'}));return true;
});
async function inject(){
  const tabs=await chrome.tabs.query({url:chrome.runtime.getManifest().host_permissions});
  for(const tab of tabs)if(tab.id&&!tab.incognito&&!tab.discarded){
    try{await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});await scan(tab.id);}catch{/* restricted/closing page */}
  }
  // Initial adoption is limited to this discovery batch, never to later background autoplay.
  setTimeout(()=>{void ready.then(async()=>{
    if(coordinator.state.owner!==null||coordinator.state.candidate)return;
    const eligible=Object.values(coordinator.state.media).filter(m=>tabs.some(t=>t.id===m.tab)&&!m.hold&&!m.blocked&&!m.ended&&!m.conflict&&(m.playing||m.receipt));
    if(eligible.length===1)await coordinator.dispatch({type:'select',tab:eligible[0].tab});
    else if(eligible.length>1){coordinator.state.errors[-1]='여러 미디어 감지 · 팝업에서 담당을 선택하세요';await coordinator.persist();}
  }).catch(()=>{});},300);
}
chrome.runtime.onInstalled.addListener(()=>{void ready.then(inject).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{void ready.then(inject).catch(()=>{});});
void ready.then(async()=>{desktop.update();await focus();await coordinator.probeAll();await coordinator.dispatch({type:'expire',now:Date.now()});}).catch(()=>{});
