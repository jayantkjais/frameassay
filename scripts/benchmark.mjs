// A local, label-blind run of the same browser pipeline used by the interface.
// Existing rows are resumed only if the test inputs and rules match.
import { hash, policy, pipeline } from './fingerprint.mjs';
import { readFile, appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { platform, arch } from 'node:os';
import { browserTest } from '../tests/support.mjs';

const [folder, output, manifestPath='evaluation/files.json'] = process.argv.slice(2);
if (!folder || !output) throw Error('Usage: node scripts/benchmark.mjs FILE_DIRECTORY RESULTS.jsonl [MANIFEST.json]');
const inputs = JSON.parse(await readFile(manifestPath,'utf8'));
const resave = process.env.RESAVE_75 === '1';
const manifest = resave ? inputs.filter(x=>/\.(png|jpe?g|webp)$/i.test(x.name)) : inputs;
if (!manifest.length) throw Error('No matching media in this manifest.');
if(process.env.LITE==='1' && process.env.EXTENDED==='1') throw Error('Choose a single mode.');
const mode = process.env.LITE==='1'?'lite':process.env.EXTENDED === '1' ? 'extended':'standard';
if (resave && mode!=='standard') throw Error('The JPEG experiment uses standard mode.');
const existing = (await readFile(output,'utf8').catch(e => { if (e.code==='ENOENT') return ''; throw e; }))
  .trim().split('\n').filter(Boolean).map(JSON.parse);
if (existing.some(r => r.pipeline !== pipeline || r.mode !== mode || !!r.resave!==resave)) throw Error('Start a fresh results file after policy or mode changes.');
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
  const isolated=await page.evaluate(()=>crossOriginIsolated);
  if (process.env.WEB_RUNTIME==='1' && isolated) throw Error('Expected the single-threaded hosting path.');
  const environment = { browser:browser.version(), platform:platform(), arch:arch(), isolated };
  for (const {name,sha256} of manifest) {
    if (done.has(sha256)) continue;
    if (!/^[a-z0-9_-]+\.(png|jpg|webp|mp4|webm|mov)$/i.test(name)) throw Error('Unexpected name.');
    const path = resolve(folder,name);
    if (hash(await readFile(path)) !== sha256) throw Error('Mismatched sample: '+name);
    await page.locator('#bench').setInputFiles(path);
    const result = await page.evaluate(async ({mode,resave}) => {
      const {analyze,decide,pixelDecision,ruleVersion} = await import('./app.js');
      const input = document.querySelector('#bench');
      const source = input.files[0];
      input.value = '';
      let bytes=source;
      let copy;
      if (resave) {
        // Only the encoded copy reaches analyze(). No altered media is stored.
        const bitmap=await createImageBitmap(source,{imageOrientation:'from-image'});
        const canvas=document.createElement('canvas');
        try {
          canvas.width=bitmap.width;
          canvas.height=bitmap.height;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle='white';
          ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(bitmap,0,0);
          bytes=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.75));
          if (!bytes || bytes.type!=='image/jpeg') throw Error('No JPEG encoder.');
          const digest=await crypto.subtle.digest('SHA-256',await bytes.arrayBuffer());
          copy={mime:bytes.type,quality:.75,width:canvas.width,height:canvas.height,
            bytes:bytes.size,sha256:Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')};
        } finally {
          bitmap.close();
          canvas.width=canvas.height=0;
        }
      }
      const file = new File([bytes],'sample',{type:'application/octet-stream'});
      const start = performance.now();
      const signal = AbortSignal.timeout(mode === 'extended' ? 600000 : 150000);
      try {
        const report = await analyze(file,{signal,mode,update:()=>{}});
        const elapsedMs = Math.round(performance.now()-start);
        const decision = decide(report);
        const frames = report.kind === 'video' ? report.frames : [report];
        return {resave:copy,ruleVersion,elapsedMs,decision:decision.kind,reason:decision.title,report,
          frameLabels:frames.map(f=>pixelDecision(f,report.kind==='video'&&mode!=='lite'?'standard':mode).kind)};
      } catch(e) {
        return {ruleVersion,elapsedMs:Math.round(performance.now()-start),decision:'error',error:e.message};
      }
    },{mode,resave});
    if (unexpected.length) throw Error('Unexpected network request in the analysis path.');
    if (resave && !result.resave) throw Error('JPEG analysis failed for '+name+' · '+result.error);
    const expected=resave ? result.resave.sha256 : sha256;
    if (result.report && expected !== result.report.digest) throw Error('Digest mismatch: '+name);
    const record = {name,sha256,mode,policy,pipeline,environment,...result};
    await appendFile(output,JSON.stringify(record)+'\n');
    console.log(name,result.decision,result.elapsedMs,result.error ?? '');
    done.add(sha256);
  }
});
