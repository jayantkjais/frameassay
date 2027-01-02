import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {classify} from '../experiments/hybrid/infer.mjs';
import {texture} from '../experiments/trace/score.mjs';
import {hash} from './fingerprint.mjs';

const dir='evaluation/check-09/';
const load=async path=>JSON.parse(await readFile(path));
const gz=async name=>gunzipSync(await readFile(dir+name)).toString().trim().split('\n').map(JSON.parse);
const meta=await load(dir+'sources.json');
const readings=await gz('measurements.jsonl.gz');
const training=await gz('clips.jsonl.gz');
const old=await load('experiments/trace/compact.json');
const photo=await load('experiments/hybrid/photo.json'), video=await load('experiments/hybrid/video.json');
const previous=new Map();
for(const path of ['files','holdout','check-05/sources','check-06/sources','check-07/sources','check-07/follow-up','check-08/development','check-08/sources']){
  for (const f of await load('evaluation/'+path+'.json')) previous.set(f.sha256,f.label);
}
assert.equal(readings.length,meta.length);
assert.equal(meta.length,new Set(meta.map(r=>r.sha256)).size);
assert.equal(training.length,1015);
for (const r of training) {
  assert.equal(r.label,previous.get(r.sha256));
  assert.equal(r.version,training[0].version);
}
const rows=readings.map((r,i)=>{
  const f=meta[i];
  assert(!previous.has(f.sha256));
  assert.equal(f.sha256,r.sha256);
  assert.match(f.source,/^https:\/\/huggingface\.co\/datasets\//);
  assert.equal(r.version,old.features);
  const movie=f.name.endsWith('.mp4');
  if(movie){
    assert.equal(r.clip.sha256,r.sha256);
    assert.equal(r.clip.version,training[0].version);
  }
  const vector=movie?r.clip.vector:r.raw;
  const result=vector?classify(vector,movie?video:photo):'skipped';
  const before=!!r.raw&&texture(r.raw,movie?old.video:old.image)>=0;
  return {...f,movie,before,result,flag:result==='flag',review:result==='review',skip:!vector,
    jpeg:r.jpeg&&classify(r.jpeg,photo)==='flag',small:!movie&&r.scaled&&classify(r.scaled,photo)==='flag'};
});
const rate=(list,key)=>{
  const hits=list.filter(r=>r[key]).length;
  return hits+'/'+list.length+' ('+(hits*100/list.length).toFixed(1)+'%)';
};
const lines=['FrameAssay 0.9.0 · Quick check','Flags are model estimates. They do not establish whether AI was used.',
  'Generated = detection rate. Reference = false alarm rate. Every file counts, including skips.',
  'Review suggestions are separate. Old = experimental texture model in 0.8.0, not Standard.',
  'Photo copies are browser JPEG 88 or resized to a 256 px short edge then JPEG 82.',
  '', 'Dataset | Old | Quick visual flag | Review only | Skipped | JPEG 88 | Resized'];
function show(label,list){
  lines.push([label.padEnd(18),rate(list,'before'),rate(list,'flag'),list.filter(r=>r.review).length,
    list.filter(r=>r.skip).length,...(list[0].movie?['–','–']:[rate(list,'jpeg'),rate(list,'small')])].join(' | '));
}
for(const movie of [false,true])for(const label of ['synthetic','camera']){
  const block=rows.filter(r=>r.movie===movie&&r.label===label);
  show((label==='camera'?'Reference ':'Generated ')+(movie?'videos':'photos'),block);
  for(const family of [...new Set(block.map(r=>r.name.match(/^[a-z]+/)[0]))].sort()){
    show('  '+family,block.filter(r=>r.name.startsWith(family)));
  }
}
console.log(lines.join('\n'));
const tags=(await readFile(dir+'tags.jsonl','utf8')).trim().split('\n').map(JSON.parse);
assert.equal(tags.length,meta.length);
for(const [i,row] of tags.entries()) assert.equal(row.sha256,meta[i].sha256);
lines.push('', 'Recognized source declarations: '+tags.filter(r=>r.tags.claim!=='none').length+
  '. Credential containers: '+tags.filter(r=>r.tags.credentials).length+'.',
  'A container alone is not a trusted record. No signature is used to label these measurements.',
  'Protocol and limitations: https://github.com/jayantkjais/frameassay/tree/main/evaluation/check-09');
const output=lines.join('\n')+'\n';
const lock={};
for(const path of ['photo.json','video.json','train.py','motion.mjs','infer.mjs','video.mjs']
  .map(n=>'experiments/hybrid/'+n).concat(['sources.json','tags.jsonl','measurements.jsonl.gz','clips.jsonl.gz'].map(n=>dir+n),
    ['src/metadata.ts','experiments/trace/features.mjs','src/evidence.ts'])){
  lock[path]=hash(await readFile(path));
}
if(process.argv.includes('--write')){
  await writeFile('public/quick-results.txt',output);
  await writeFile(dir+'manifest.json',JSON.stringify(lock,null,2)+'\n');
}else{
  assert.deepEqual(await load(dir+'manifest.json'),lock);
  assert.equal(await readFile('public/quick-results.txt','utf8'),output);
}
