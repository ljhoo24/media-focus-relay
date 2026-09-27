import { afterEach, expect, it, vi } from 'vitest';
import type { Media } from '../../src/shared/types';

const { coordinator } = vi.hoisted(() => ({ coordinator: {
  state: { media: {} as Record<number, Media>, settings: { enabled: true }, errors: {} },
  restore: vi.fn(async () => {}), dispatch: vi.fn(async () => {}), probeAll: vi.fn(async () => {}),
  guardEarly: vi.fn(async () => {}), clearEarly: vi.fn(), hold: vi.fn(async () => {}),
  forget: vi.fn(async () => {}), retryCandidate: vi.fn(),
  receive: vi.fn(async (tab: number, document: string, window: number, snapshot: Media) => {
    coordinator.state.media[tab] = { ...snapshot, tab, document, window };
  }),
} }));
vi.mock('../../src/background/coordinator', () => ({ Coordinator: class { constructor() { return coordinator; } } }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('a delayed loading event does not retire the new document or hold its playback', async () => {
  const listeners: Record<string, (...args: any[]) => any> = {};
  const event = (name: string) => ({ addListener: (fn: (...args: any[]) => any) => { listeners[name] = fn; } });
  const url = 'https://www.youtube.com/watch?v=new-tab';
  const tab = { id: 1, windowId: 1, url, incognito: false };
  vi.stubGlobal('__FIXTURE__', false);
  vi.stubGlobal('chrome', {
    runtime: { id: 'self', onMessage: event('message'), onInstalled: event('installed'), onStartup: event('startup') },
    windows: { getAll: async () => [], onFocusChanged: event('focus') },
    tabs: {
      get: async () => tab, sendMessage: async () => ({}),
      onActivated: event('activated'), onAttached: event('attached'), onRemoved: event('removed'),
      onReplaced: event('replaced'), onCreated: event('created'), onUpdated: event('updated'),
    },
  });
  await import('../../src/background/index');
  const snapshot = { session: 'youtube:new-tab', element: 'video', sequence: 1, kind: 'unknown',
    playing: true, ready: false, ended: false, hold: false, receipt: null, blocked: false, evidence: 'fixture' };
  const send = (documentId: string, sequence: number, ready: boolean) => new Promise(resolve => {
    listeners.message({ v: 1, type: 'SNAPSHOT', snapshot: { ...snapshot, sequence, ready } },
      { id: 'self', frameId: 0, tab, documentId, url }, resolve);
  });
  expect(await send('new-document', 1, false)).toEqual({ ok: true });
  listeners.updated(1, { status: 'loading' }, tab);
  await vi.waitFor(() => expect(coordinator.guardEarly).toHaveBeenCalled());
  expect(await send('new-document', 2, true)).toEqual({ ok: true });
  expect(coordinator.hold).not.toHaveBeenCalled();
  expect(coordinator.state.media[1].ready).toBe(true);

  // A confirmed replacement still retires the previous document.
  expect(await send('replacement-document', 1, true)).toEqual({ ok: true });
  expect(await send('new-document', 3, true)).toEqual({ ok: false });
});
