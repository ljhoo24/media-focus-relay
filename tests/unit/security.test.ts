import { expect,it } from 'vitest';
import { isSnapshot,isUiSender } from '../../src/shared/validation';
import { ownsMute } from '../../src/background/lease';
it('web page sender cannot invoke UI commands',()=>{expect(isUiSender({id:'self',url:'https://www.youtube.com/watch?v=x',tab:{id:1} as chrome.tabs.Tab},'self')).toBe(false);expect(isUiSender({id:'self',url:'chrome-extension://self/popup.html'},'self')).toBe(true);});
it('malformed snapshots rejected',()=>{expect(isSnapshot({playing:'yes',sequence:Infinity})).toBe(false);expect(isSnapshot(null)).toBe(false);});
it('extension options page in a tab is an authorized UI sender',()=>{expect(isUiSender({id:'self',url:'chrome-extension://self/options.html',tab:{id:3} as chrome.tabs.Tab},'self')).toBe(true);});
it('only owned false-to-true lease is reversible',()=>{const lease={originalMuted:false,changed:true,reasons:[],conflict:false};expect(ownsMute(lease,{muted:true,reason:'extension',extensionId:'self'},'self')).toBe(true);expect(ownsMute(lease,{muted:true,reason:'user'},'self')).toBe(false);expect(ownsMute(lease,{muted:true,reason:'extension',extensionId:'other'},'self')).toBe(false);expect(ownsMute({...lease,changed:false},{muted:true,reason:'extension',extensionId:'self'},'self')).toBe(false);});
