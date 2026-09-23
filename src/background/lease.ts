import type { Lease } from '../shared/types';
export function ownsMute(lease: Lease | undefined, info: chrome.tabs.MutedInfo | undefined, id: string): boolean {
  return !!lease?.changed&&!lease.conflict&&!!info?.muted&&info.reason==='extension'&&info.extensionId===id;
}
