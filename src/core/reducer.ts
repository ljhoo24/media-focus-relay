import { defaults, type State, type Media, type Event, type Effect, type Reason } from '../shared/types';
export const initial = (): State => ({ version: 1, epoch: 0, focused: null, browserFocused: false, owner: null, candidate: null, history: [], media: {}, settings: { ...defaults }, errors: {} });
export const recoverable = (m?: Media): boolean => !!m && !m.conflict && !m.hold && !m.ended && !m.blocked && (m.playing || !!m.receipt);
export const effectiveKind = (m: Media) => m.override ?? m.kind;
export function reasons(s: State, tab: number): Reason[] {
  if (!s.settings.enabled || s.media[tab]?.conflict) return [];
  const r: Reason[] = [];
  if (s.desktop) r.push('desktop');
  if (s.owner !== tab) r.push('nonOwner');
  if (s.candidate?.tab === tab) r.push('transitionGuard');
  if (!s.browserFocused && s.settings.muteWhenChromeUnfocused) r.push('browserBlur');
  return r;
}
export function reduce(state: State, event: Event, now = Date.now()): { state: State; effects: Effect[] } {
  const s = structuredClone(state); const effects: Effect[] = [];
  const cancel = () => { s.epoch++; s.candidate = null; };
  const select = (tab: number) => {
    if (!s.settings.enabled || s.desktop || s.owner === tab || s.candidate?.tab === tab || !recoverable(s.media[tab])) return;
    s.epoch++; s.candidate = { tab, epoch: s.epoch, phase: 'prepare', expires: now + 8000 };
    effects.push({ type: 'prepare', tab, epoch: s.epoch });
  };
  const commit = () => {
    const tab = s.candidate!.tab;
    if (s.owner !== null && s.media[s.owner]) s.history = [s.owner, ...s.history.filter(t => t !== s.owner && t !== tab)].slice(0, 30);
    else s.history = s.history.filter(t => t !== tab);
    s.owner = tab; s.candidate = null; delete s.errors[tab];
  };
  switch (event.type) {
    case 'desktop': {
      if (event.playing) {
        if (!s.settings.enabled || !s.settings.desktopLink) break;
        if (s.candidate) cancel();
        s.desktop = true;
      } else if (s.desktop) {
        s.desktop = false;
        const owner = s.owner === null ? undefined : s.media[s.owner];
        if (event.take !== undefined) {
          // Keep the former owner suppressed until the selected tab is ready.
          if (s.owner !== null && event.take !== s.owner) {
            s.history = [s.owner, ...s.history.filter(t => t !== s.owner)].slice(0, 30);
            s.owner = null;
          }
          select(event.take);
        }
        else if (owner?.receipt && (!s.settings.restoreOnClose || !event.restore)) {
          owner.hold = true;
          owner.receipt = null;
        }
      }
      break;
    }
    case 'focus':
      if (event.tab !== s.focused && s.candidate) cancel();
      s.focused = event.tab; s.browserFocused = event.browserFocused;
      if (event.browserFocused && event.tab !== null) select(event.tab);
      break;
    case 'snapshot': {
      const m = event.media, old = s.media[m.tab];
      if (old?.document === m.document && old.sequence >= m.sequence) break;
      const same = old?.document === m.document && old.session === m.session;
      s.media[m.tab] = { ...m, conflict: old?.conflict ?? false, override: same ? old?.override : undefined };
      if (!same) { s.history = s.history.filter(t => t !== m.tab); if (s.candidate?.tab === m.tab) cancel(); }
      if (s.candidate?.tab === m.tab && (old?.element !== m.element || !recoverable(s.media[m.tab]) ||
        (s.candidate.phase === 'suppress' && (!m.ready || !m.playing)))) cancel();
      if (s.browserFocused && m.tab === s.focused) select(m.tab);
      break;
    }
    case 'select': select(event.tab); break;
    case 'prepared':
      if (s.candidate?.epoch !== event.epoch || s.candidate.tab !== event.tab || s.candidate.phase !== 'prepare') break;
      if (!event.ok) { s.errors[event.tab] = event.error ?? '재개 필요'; cancel(); break; }
      if (s.owner !== null && s.media[s.owner]) {
        s.candidate.phase = 'suppress'; effects.push({ type: 'suppress', tab: s.owner, epoch: s.epoch });
      } else commit();
      break;
    case 'suppressed':
      if (s.candidate?.epoch !== event.epoch || s.candidate.phase !== 'suppress' || s.owner !== event.tab) break;
      if (event.ok) commit();
      else { s.errors[event.tab] = event.error ?? '음소거 실패'; cancel(); }
      break;
    case 'remove': {
      const wasOwner = s.owner === event.tab;
      delete s.media[event.tab]; delete s.errors[event.tab]; s.history = s.history.filter(t => t !== event.tab);
      if (s.candidate?.tab === event.tab) cancel();
      if (wasOwner) { s.owner = null; cancel(); }
      if (wasOwner && event.closed) {
        if (s.focused !== null && recoverable(s.media[s.focused])) select(s.focused);
        if (!s.candidate && s.settings.restoreOnClose) { const tab = s.history.find(t => recoverable(s.media[t])); if (tab !== undefined) select(tab); }
      }
      break;
    }
    case 'settings':
      Object.assign(s.settings, event.settings);
      if (!s.settings.enabled) { s.desktop = false; cancel(); s.owner = null; s.history = []; for (const m of Object.values(s.media)) { m.receipt = null; m.hold = !m.playing; } }
      else if (s.focused !== null) select(s.focused);
      break;
    case 'hold':
      if (s.media[event.tab]) { s.media[event.tab].hold = true; s.media[event.tab].receipt = null; }
      if (s.candidate?.tab === event.tab) cancel(); break;
    case 'conflict':
      if (s.media[event.tab]) { s.media[event.tab].conflict = true; s.media[event.tab].receipt = null; }
      if (s.candidate?.tab === event.tab) cancel(); break;
    case 'reclaim': if (s.media[event.tab]) s.media[event.tab].conflict = false; break;
    case 'override': if (s.media[event.tab]) s.media[event.tab].override = event.kind === 'auto' ? undefined : event.kind; break;
    case 'expire': if (s.candidate && event.now >= s.candidate.expires) { s.errors[s.candidate.tab] = '전환 시간 초과 · 수동 재생 필요'; cancel(); } break;
  }
  return { state: s, effects };
}
