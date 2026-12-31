// A local, label-blind run of the same browser pipeline used by the interface.
// Existing rows are resumed only if the test inputs and rules match.
import { createHash } from 'node:crypto';
import { readFile, appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { platform, arch } from 'node:os';
import { browserTest } from '../tests/support.mjs';

const [folder, output, manifestPath='evaluation/files.json'] = process.argv.slice(2);
if (!folder || !output) throw Error('Usage: node scripts/benchmark.mjs FILE_DIRECTORY RESULTS.jsonl [MANIFEST.json]');
const manifest = JSON.parse(await readFile(manifestPath,'utf8'));
const mode = process.env.EXTENDED === '1' ? 'extended':'standard';
const hash = data => createHash('sha256').update(data).digest('hex');
const policy = hash(await readFile('src/policy.ts'));
const versions = await Promise.all(['src/policy.ts','src/analyze.ts','src/inspect.ts','src/files.ts','src/cred.ts',
  'src/sample.ts','src/visual.ts','public/trust.json','models.lock.json','package-lock.json'].map(async path=>[path,hash(await readFile(path))]));
const pipeline = hash(JSON.stringify(versions));
const existing = (await readFile(output,'utf8').catch(e => { if (e.code==='ENOENT') return ''; throw e; }))
  .trim().split('\n').filter(Boolean).map(JSON.parse);
if (existing.some(r => r.pipeline !== pipeline || r.mode !== mode)) throw Error('Start a fresh results file after policy or mode changes.');
if (existing.length > manifest.length || existing.some((row,index) =>
  row.name !== manifest[index].name || row.sha256 !== manifest[index].sha256)) {
  throw Error('Unrelated or out-of-order results exist. Use a new output path.');
}
const done = new Set(existing.map(r => r.sha256));
if (done.size !== existing.length || new Set(manifest.map(r=>r.sha256)).size !== manifest.length) {
  throw Error('Duplicate sample hashes are not allowed.');
}

await browserTest(async ({browser,url}) => {
  const page = await browser.newPage();
  page.on('pageerror',err=>console.error(err.message));
  page.on('console',m=>{ if(m.type()==='warning') console.error(m.text().slice(0,200)); });
  const unexpected = [];
  page.on('request',r=>{
    if (!r.url().startsWith(url) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) unexpected.push(r.url());
  });
  await page.goto(url);
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type='file';
    input.id='bench';
    input.hidden=true;
    document.body.appendChild(input);
  });
  const environment = { browser:browser.version(), platform:platform(), arch:arch() };
  for (const {name,sha256} of manifest) {
    if (done.has(sha256)) continue;
    if (!/^[a-z0-9_-]+\.(png|jpg|webp|mp4|webm|mov)$/i.test(name)) throw Error('Unexpected name.');
    const path = resolve(folder,name);
    if (hash(await readFile(path)) !== sha256) throw Error('Mismatched sample: '+name);
    await page.locator('#bench').setInputFiles(path);
    const result = await page.evaluate(async mode => {
      const {analyze,decide,pixelDecision,ruleVersion} = await import('./app.js');
      const input = document.querySelector('#bench');
      const source = input.files[0];
      const file = new File([source],'sample',{type:'application/octet-stream'});
      input.value = '';
      const start = performance.now();
      const signal = AbortSignal.timeout(mode === 'extended' ? 600000 : 150000);
      try {
        const report = await analyze(file,{signal,mode,update:()=>{}});
        const elapsedMs = Math.round(performance.now()-start);
        const decision = decide(report);
        const frames = report.kind === 'video' ? report.frames : [report];
        return {ruleVersion,elapsedMs,decision:decision.kind,reason:decision.title,report,
          frameLabels:frames.map(f=>pixelDecision(f,report.kind==='video'?'standard':mode).kind)};
      } catch(e) {
        return {ruleVersion,elapsedMs:Math.round(performance.now()-start),decision:'error',error:e.message};
      }
    },mode);
    if (unexpected.length) throw Error('Unexpected network request in the analysis path.');
    if (result.report && sha256 !== result.report.digest) throw Error('Digest mismatch: '+name);
    const record = {name,sha256,mode,policy,pipeline,environment,...result};
    await appendFile(output,JSON.stringify(record)+'\n');
    console.log(name,result.decision,result.elapsedMs,result.error ?? '');
    done.add(sha256);
  }
});
