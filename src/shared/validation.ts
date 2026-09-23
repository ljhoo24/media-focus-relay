import type { Snapshot } from './types';
export function isSnapshot(value: unknown): value is Snapshot {
  if(!value || typeof value!=='object')return false;
  const s=value as Record<string,unknown>;
  return ['session','element','evidence'].every(k=>typeof s[k]==='string'&&(s[k] as string).length<200) && Number.isSafeInteger(s.sequence) && (s.sequence as number)>0 && ['vod','live','unknown'].includes(s.kind as string) && ['playing','ready','ended','hold','blocked'].every(k=>typeof s[k]==='boolean') && (s.receipt===null||typeof s.receipt==='string'&&s.receipt.length<200);
}
export function isUiSender(sender: chrome.runtime.MessageSender, id: string): boolean {
  return sender.id===id && !!sender.url && ['popup.html','options.html','diagnostics.html'].some(page=>sender.url===`chrome-extension://${id}/${page}`);
}
