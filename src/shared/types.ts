export type Kind = 'vod' | 'live' | 'unknown';
export type Reason = 'desktop' | 'nonOwner' | 'transitionGuard' | 'browserBlur' | 'recoveryGuard';
export interface Snapshot {
  session: string; element: string; sequence: number; kind: Kind;
  playing: boolean; ready: boolean; ended: boolean; hold: boolean;
  userPlay?: boolean;
  receipt: string | null; evidence: string; blocked: boolean;
}
export interface Media extends Snapshot { tab: number; document: string; window: number; conflict: boolean; override?: Kind; }
export interface Settings { desktopLink?: boolean; enabled: boolean; restoreOnClose: boolean; muteWhenChromeUnfocused: boolean; debug: boolean; }
export const defaults: Settings = { desktopLink: false, enabled: true, restoreOnClose: true, muteWhenChromeUnfocused: false, debug: false };
export interface Candidate { tab: number; epoch: number; phase: 'prepare' | 'suppress'; expires: number; }
export interface State {
  desktop?: boolean;
  version: 1; epoch: number; focused: number | null; browserFocused: boolean;
  owner: number | null; candidate: Candidate | null; history: number[];
  media: Record<number, Media>; settings: Settings; errors: Record<number, string>;
}
export type Effect = { type: 'prepare' | 'suppress'; tab: number; epoch: number };
export type Event =
  | { type: 'desktop'; playing: boolean; take?: number; restore?: boolean }
  | { type: 'snapshot'; media: Media }
  | { type: 'focus'; tab: number | null; browserFocused: boolean }
  | { type: 'select'; tab: number }
  | { type: 'prepared' | 'suppressed'; tab: number; epoch: number; ok: boolean; error?: string }
  | { type: 'remove'; tab: number; closed: boolean }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'hold' | 'conflict' | 'reclaim'; tab: number }
  | { type: 'override'; tab: number; kind: Kind | 'auto' }
  | { type: 'expire'; now: number };
export interface Lease { originalMuted: boolean; changed: boolean; reasons: Reason[]; conflict: boolean; }
export interface Command { v: 1; type: 'COMMAND'; action: 'PROBE' | 'PAUSE' | 'RESUME' | 'HOLD' | 'RESET'; generation: string; epoch: number; operation: string; session: string; element: string; receipt?: string | null; }
export interface Result { ok: boolean; snapshot?: Snapshot; error?: string; }
