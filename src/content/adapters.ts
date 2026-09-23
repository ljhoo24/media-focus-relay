import type { Kind } from '../shared/types';
declare const __FIXTURE__: boolean;
export function route(raw: string): {site: string; session: string} | null {
  try {
    const u=new URL(raw);
    if (__FIXTURE__ && u.hostname === '127.0.0.1' && u.pathname === '/fixture') return {site:'fixture',session:'fixture:'+u.searchParams.get('id')};
    if (u.protocol !== 'https:') return null;
    if (u.hostname === 'www.youtube.com' && u.pathname === '/watch' && /^[\w-]{1,100}$/.test(u.searchParams.get('v') ?? '')) return {site:'youtube',session:'youtube:'+u.searchParams.get('v')};
    if (u.hostname === 'chzzk.naver.com' && /^\/(live\/[a-f0-9]{32}|video\/\d+)\/?$/.test(u.pathname)) return {site:'chzzk',session:'chzzk:'+u.pathname};
  } catch { /* URL unavailable */ }
  return null;
}
export function discover(doc: Document, raw: string): {video: HTMLVideoElement; session: string; kind: Kind; evidence: string} | null {
  const r=route(raw); if (!r) return null;
  let selector: string;
  if (__FIXTURE__ && r.site === 'fixture') selector='video[data-fixture-primary]';
  else if(r.site==='youtube') selector='#movie_player > .html5-video-container > video.html5-main-video';
  else selector='.webplayer-internal-core-source-container .webplayer-internal-video';
  const videos=[...doc.querySelectorAll<HTMLVideoElement>(selector)].filter(v=>v.isConnected);
  if(videos.length!==1) return null;
  const video=videos[0]; let kind: Kind='unknown', evidence='classification-unverified';
  if (__FIXTURE__ && r.site==='fixture') { const k=video.dataset.kind; kind=k==='vod'||k==='live'?k:'unknown';evidence='test-fixture-only'; }
  else if(r.site==='chzzk') {kind=new URL(raw).pathname.startsWith('/live/')?'live':'vod';evidence='observed-watch-route-and-primary-container';}
  else if(r.site==='youtube') {
    // These DOM shapes were observed on live + replay on 2026-09-23. Bind metadata to this URL.
    const ids=doc.querySelectorAll('meta[itemprop="identifier"]');
    const time=doc.querySelector('#movie_player .ytp-time-display');
    if(ids.length===1&&ids[0].getAttribute('content')===new URL(raw).searchParams.get('v')&&time){
      if(time.classList.contains('ytp-live')&&time.querySelector('.ytp-live-badge')){kind='live';evidence='youtube-matching-identifier-and-live-time-control';}
      else {
        const metadata=doc.querySelector('meta[itemprop="duration"]')?.getAttribute('content')??'';
        const match=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(metadata);
        const seconds=match?Number(match[1]??0)*3600+Number(match[2]??0)*60+Number(match[3]??0):0;
        const label=time.querySelector('.ytp-time-duration')?.textContent?.trim()??'';
        const ui=/^\d+(?::\d{2}){1,2}$/.test(label)?label.split(':').reduce((n,x)=>n*60+Number(x),0):0;
        // A replay may still have isLiveBroadcast=True. Require matching metadata + VOD UI + media.
        if(seconds>0&&ui>0&&Math.abs(seconds-ui)<=2&&video.readyState>=1&&Math.abs(video.duration-seconds)<=2){kind='vod';evidence='youtube-matching-identifier-vod-time-control-and-duration';}
      }
    }
  }
  return {video,session:r.session,kind,evidence};
}
