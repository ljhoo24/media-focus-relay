import type { State, Lease } from '../shared/types';
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T|null;
const send=(type:string,body:object={})=>chrome.runtime.sendMessage({v:1,type,...body});
async function refresh(){
  try{
    const result=await send('GET_STATUS');if(!result?.ok)throw new Error();
    const s:State=result.state,tab=result.activeTab as number|undefined,m=tab===undefined?undefined:s.media[tab];
    const owner=s.owner===null?undefined:s.media[s.owner];
    if($('extensionId'))$('extensionId')!.textContent=chrome.runtime.id;
    const link=$<HTMLInputElement>('desktopLink');
    if(link)link.checked=!!s.settings.desktopLink;
    if($('desktopStatus'))$('desktopStatus')!.textContent=result.desktopStatus;
    if(s.desktop&&$('owner'))$('owner')!.textContent='VideoPlayer에서 재생 중';
    else if($('owner'))$('owner')!.textContent=owner?`탭 ${owner.tab} · ${owner.session.split(':')[0]} · ${owner.override??owner.kind} · ${owner.blocked?'수동 재생 필요':owner.hold?'자동 재개 보류':owner.playing?'재생 중':'정지'}`:'담당 없음 · 영상을 직접 재생하세요';
    if($('notice'))$('notice')!.textContent=m?.conflict?'외부 제어와 충돌하여 제어를 양보했습니다.':m?.kind==='unknown'&&!m.override?'종류 판별 근거 부족: 음소거만 적용합니다. 필요하면 현재 세션을 VOD로 지정하세요.':s.candidate?'전환 준비 중 · 기존 담당 유지':'';
    for(const key of ['enabled','restoreOnClose','muteWhenChromeUnfocused','debug'] as const){const el=$<HTMLInputElement>(key);if(el)el.checked=s.settings[key];}
    for(const id of ['select','hold','reclaim']){const el=$<HTMLButtonElement>(id);if(el)el.disabled=!m||!s.settings.enabled;}
    const kind=$<HTMLSelectElement>('kind');if(kind){kind.disabled=!m;kind.value=m?.override??'auto';}
    if($('diagnostic')){
      const sanitized={...s,media:Object.values(s.media).map(x=>({tab:x.tab,site:x.session.split(':')[0],kind:x.kind,override:x.override,playing:x.playing,ready:x.ready,hold:x.hold,receipt:!!x.receipt,conflict:x.conflict,blocked:x.blocked})),leases:result.leases as Record<number,Lease>,logs:result.logs};
      $('diagnostic')!.textContent=JSON.stringify(sanitized,null,2);
    }
    if($('errors'))$('errors')!.textContent=Object.entries(s.errors).map(([tab,error])=>`탭 ${tab}: ${error}`).join('\n');
  }catch{if($('errors'))$('errors')!.textContent='상태를 읽을 수 없습니다. 확장 새로고침 후 다시 여세요.';}
}
for(const [id,type] of [['select','SELECT'],['hold','HOLD'],['reclaim','RECLAIM']] as const)$(id)?.addEventListener('click',async()=>{await send(type);await refresh();});
$<HTMLInputElement>('enabled')?.addEventListener('change',async e=>{await send('SET_ENABLED',{enabled:(e.target as HTMLInputElement).checked});await refresh();});
for(const key of ['restoreOnClose','muteWhenChromeUnfocused','debug'])$(key)?.addEventListener('change',async e=>{await send('SETTINGS',{settings:{[key]:(e.target as HTMLInputElement).checked}});await refresh();});
$<HTMLInputElement>('desktopLink')?.addEventListener('change',async e=>{
  const input=e.target as HTMLInputElement;
  const permissions:chrome.permissions.Permissions={permissions:['nativeMessaging']};
  try{
    if(input.checked&&!await chrome.permissions.request(permissions)){input.checked=false;return;}
    await send('SETTINGS',{settings:{desktopLink:input.checked}});
    if(!input.checked)await chrome.permissions.remove(permissions);
    await refresh();
  }catch{
    input.checked=false;
    if($('errors'))$('errors')!.textContent='연동 권한을 확인하세요.';
  }
});
$('kind')?.addEventListener('change',async e=>{await send('OVERRIDE',{kind:(e.target as HTMLSelectElement).value});await refresh();});
$('refresh')?.addEventListener('click',()=>void refresh());
$('copy')?.addEventListener('click',async()=>{await navigator.clipboard.writeText($('diagnostic')?.textContent??'');$('copy')!.textContent='복사됨';});
void refresh();
