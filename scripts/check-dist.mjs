import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const m=JSON.parse(await readFile('dist/manifest.json','utf8'));
assert.equal(m.manifest_version,3);assert.deepEqual(m.permissions,['storage','scripting']);
assert.deepEqual(m.host_permissions,['https://www.youtube.com/*','https://chzzk.naver.com/*']);
assert.deepEqual(m.content_scripts[0].matches,m.host_permissions);assert.equal(m.content_scripts[0].all_frames,false);
for(const f of ['background.js','content.js','ui.js']){const text=await readFile(`dist/${f}`,'utf8');assert(!text.includes('127.0.0.1'),`test host in ${f}`);assert(!/\beval\(|new Function\(/.test(text));}
for(const f of ['popup.html','options.html','diagnostics.html']){const text=await readFile(`dist/${f}`,'utf8');assert(!/<script[^>]*src="https?:/.test(text));}
console.log('PASS: MV3, exact two-host permissions, no fixture host / eval / remote scripts');
