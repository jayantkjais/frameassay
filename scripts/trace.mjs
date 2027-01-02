// Replay stored measurements. No files or model weights are fetched here.
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {decide} from '../src/policy.ts';
import {texture, additionalSignal} from '../experiments/trace/score.mjs';
import {hash, pipeline, policy} from './fingerprint.mjs';
import {validatePixels, validateRow} from './measurements.mjs';

const dir = 'evaluation/check-08/';
const json = async path => JSON.parse(await readFile(path));
const lines = async path => {
  const input = await readFile(dir + path);
  return (path.endsWith('.gz') ? gunzipSync(input) : input).toString().trim().split('\n').map(JSON.parse);
};
const meta = await json(dir+'sources.json');
const files = new Map(meta.map(f=>[f.sha256,f]));
const old = new Map();
for (const path of ['files','holdout','check-05/sources','check-06/sources','check-07/sources',
                    'check-07/follow-up','check-08/development']) {
  for (const item of await json('evaluation/'+path+'.json')) old.set(item.sha256,item.label);
}
assert.equal(files.size,meta.length);
assert.equal(new Set(meta.map(f=>f.name)).size,files.size);
for (const f of meta) {
  assert(!old.has(f.sha256));
  assert.match(f.sha256,/^[0-9a-f]{64}$/);
  assert.match(f.source,/^https:\/\/huggingface\.co\/datasets\//);
  assert(['synthetic','camera'].includes(f.label));
}
const model = await json('experiments/trace/compact.json');
const combined = await json('experiments/trace/combined.json');
assert.equal(hash(await readFile('experiments/trace/features.mjs')),model.features);
const train = await lines('train.jsonl.gz');
assert.equal(train.length,new Set(train.map(r=>r.sha256)).size);
for (const r of train) {
  assert.equal(old.get(r.sha256),r.label);
  assert.equal(r.version,model.features);
}
const test = await lines('test.jsonl.gz');
assert.equal(test.length,files.size);
const video = name => name.endsWith('.mp4');
const family = name => name.match(/^[a-z]+/)[0];
const report = [];
const print = line => report.push(line);
const rate = (rows,key) => {
  if (!rows.length) return '–';
  const count = rows.filter(r=>r[key]).length;
  return count+'/'+rows.length+' ('+(100*count/rows.length).toFixed(1)+'%)';
};
const groups = (rows,show) => {
  for (const kind of ['image','video']) {
    const group = rows.filter(r=>video(r.name)===(kind==='video'));
    for (const label of ['synthetic','camera']) {
      const block = group.filter(r=>r.label===label);
      show((label==='camera'?'Reference ':'Generated ')+kind+'s',block);
      for (const id of [...new Set(block.map(r=>family(r.name)))].sort()) {
        show('  '+id,block.filter(r=>family(r.name)===id));
      }
    }
  }
};
const compact = test.map((r,i)=>{
  const f = meta[i];
  assert.equal(f.sha256,r.sha256);
  assert.equal(r.version,model.features);
  const head = video(f.name) ? model.video : model.image;
  if (r.error) return {...f,error:r.error};
  const passes = vector=>texture(vector,head)>=0;
  return {...f,raw:passes(r.raw),jpeg:video(f.name)?null:passes(r.jpeg),scaled:passes(r.scaled)};
});
print('FrameAssay · research checks · 0.8.0');
print('A flag is a model estimate. It cannot confirm whether AI was used.');
print('Generated rows measure detection. Reference rows measure FALSE ALARMS.');
print('These are dataset labels. Reference does not mean verified camera capture.');
print('');
print('TEXTURE CHECK · separate lightweight model, no signature check');
print(train.length+' training files. '+test.length+' fresh files. Unreadable inputs count as no flag.');
print('Original | JPEG quality 88 | 256 px short side, JPEG quality 82 | skipped');
print('Video transformations apply to sampled frames, not re-encoded clips.');
groups(compact,(name,rows)=>print([name.padEnd(19),rate(rows,'raw'),
  video(rows[0].name)?'–':rate(rows,'jpeg'),rate(rows,'scaled'),rows.filter(r=>r.error).length].join(' | ')));
if (process.argv.includes('--compact')) {
  console.log(report.join('\n'));
  process.exit(0);
}

const standard = await lines('standard.jsonl');
const expected = meta.filter(({name})=>{
  const id = family(name), index = Number(name.match(/\d+/)[0]);
  if (id==='pex') return index>=300 && index<360;
  return index<({coco:60,gpt:60,photo:60,mid:60,stock:90}[id]??12);
});
assert.deepEqual(standard.map(r=>r.name).sort(),expected.map(f=>f.name).sort());
const readings = standard.map(({name,sha256,previous,report:r})=>{
  const f = files.get(sha256);
  assert.equal(name,f.name);
  assert.equal(r.digest,sha256);
  assert.equal(r.mode,'standard');
  assert.equal(r.kind,video(name)?'video':'image');
  for (const frame of r.frames??[r]) validatePixels(frame,'standard',!!r.frames);
  assert.equal(decide(r).kind,previous);
  const flag = ['possible','strong','signed-ai'].includes(previous);
  const review = additionalSignal(r,previous,combined[r.kind]);
  return {...f,flag,review,either:flag||review,strong:['strong','signed-ai'].includes(previous),
    unknown:previous==='unknown',mixed:previous==='mixed',previous};
});
print('');
print('STANDARD · preselected subset of '+standard.length+' files · Chrome decoding with native ONNX Runtime');
print('Standard includes tentative flags. The review hint uses the same readings.');
print('It does not change the decision. Counting both as detections would overstate certainty.');
print('Standard | Strong or signed | Additional review hints | Either | Inconclusive (mixed / unknown)');
groups(readings,(name,rows)=>print([name.padEnd(19),rate(rows,'flag'),rate(rows,'strong'),
  rows.filter(r=>r.review).length,rate(rows,'either'),
  rows.filter(r=>r.mixed).length+' / '+rows.filter(r=>r.unknown).length].join(' | ')));
const browser = await lines('wasm.jsonl');
const paired = browser.map(row=>{
  validateRow(row,files.get(row.sha256),'standard');
  const base = readings.find(r=>r.sha256===row.sha256);
  assert.equal(decide(row.report).kind,row.decision);
  return {same:base.previous===row.decision,
    hint:base.review===additionalSignal(row.report,row.decision,combined[row.report.kind])};
});
print('');
print('WebAssembly cross-check on the same files · matching decisions '+rate(paired,'same')+
  ', matching hint status '+rate(paired,'hint')+'.');
print('Small, related datasets and different encoders can bias results. No universal accuracy is established.');
print('Protocol and limitations: https://github.com/jayantkjais/frameassay/tree/main/evaluation/check-08');
const output = report.join('\n')+'\n';
const paths = ['train.jsonl.gz','test.jsonl.gz','standard.jsonl','sources.json','development.json','wasm.jsonl']
  .map(p=>dir+p).concat(['compact.json','combined.json','score.mjs'].map(p=>'experiments/trace/'+p));
const witness = {pipeline,policy};
for (const path of paths) witness[path]=hash(await readFile(path));
if (process.argv.includes('--write')) {
  await writeFile('public/trace-results.txt',output);
  await writeFile(dir+'manifest.json',JSON.stringify(witness,null,2)+'\n');
} else {
  assert.deepEqual(await json(dir+'manifest.json'),witness);
  assert.equal(await readFile('public/trace-results.txt','utf8'),output);
}
console.log(output);
