import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
const fixture = process.argv.includes('--fixture');
const outdir = fixture ? '.test-dist' : process.argv.includes('--videoplayer') ? 'releases/videoplayer' : 'dist';
await mkdir(outdir, {recursive:true});
await cp('public', outdir, {recursive:true});
if(!fixture)for(const name of ['background','content','ui'])await rm(`${outdir}/${name}.js.map`,{force:true});
await build({entryPoints:{background:'src/background/index.ts',content:'src/content/index.ts',ui:'src/ui/index.ts'},bundle:true,outdir,format:'iife',target:'chrome120',sourcemap:fixture,define:{__FIXTURE__:String(fixture)}});
if (fixture) {
  const m=JSON.parse(await readFile(`${outdir}/manifest.json`,'utf8'));
  m.host_permissions.push('http://127.0.0.1/*');m.content_scripts[0].matches.push('http://127.0.0.1/*');
  await writeFile(`${outdir}/manifest.json`, JSON.stringify(m,null,2));
}
console.log(`Built ${outdir} (${fixture?'isolated test':'production'})`);
