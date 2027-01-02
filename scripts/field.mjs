// Evaluate the new Standard rule against the previous decision on each file.
// Browser and native ONNX measurements are separate, even on the same input.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {decide,ruleVersion} from '../src/policy.ts';
import {hash,pipeline,policy,initialPhotoPipeline,initialPhotoPolicy} from './fingerprint.mjs';
import {lines,stats,summarize,compare,validateRow,validatePixels,replay} from './measurements.mjs';

const dir='evaluation/check-07/';
const read=name=>readFile(dir+name,'utf8');
const lock=JSON.parse(await read('manifest.json'));
assert.equal(lock.pipeline,initialPhotoPipeline);
assert.equal(lock.policy,initialPhotoPolicy);
const checked=async name=>{
  const raw=await read(name);
  assert.equal(hash(raw),lock.files[name],name+' changed');
  return raw;
};
const jsonl=async name=>(await checked(name)).trim().split('\n').map(JSON.parse);
const files=JSON.parse(await checked('sources.json'));
const native=await jsonl('native.jsonl');
const browser=await jsonl('browser.jsonl');
const previous=['files','holdout','check-05/sources','check-06/sources'];
const known=(await Promise.all(previous.map(async name=>JSON.parse(await readFile('evaluation/'+name+'.json','utf8'))))).flat();
assert.equal(native.length,files.length);
assert.equal(native.length,lock.count);
for(const key of ['name','source','sha256']) {
  const normalize=x=>key==='source'?decodeURIComponent(x[key]):x[key];
  const seen=new Set(known.map(normalize));
  for(const f of files){
    assert(!seen.has(normalize(f)),'Overlap or duplicate '+key+' on '+f.name);
    seen.add(normalize(f));
  }
}
const rows=native.map(({name,sha256,previous,report},i)=>{
  const file=files[i];
  assert.equal(name,file.name);
  assert.equal(sha256,file.sha256);
  assert.equal(report.digest,sha256);
  assert.equal(report.mode,'standard');
  const video=name.endsWith('.mp4');
  assert.equal(report.kind,video?'video':'image');
  assert.equal(report.region,undefined);
  const family=name.split('-')[0];
  const reference=['coco','sport','wild','stock'].includes(family);
  assert.equal(file.label,reference?'camera':'synthetic');
  assert.match(file.source,/^https:\/\/huggingface\.co\/datasets\/[^/]+\/[^/]+\/resolve\/[a-f0-9]{40}\//);
  assert.match(sha256,/^[a-f0-9]{64}$/);
  assert.notEqual(report.credential.status,'unavailable');
  const samples=video?report.frames:[report];
  assert(samples.length>=1&&samples.length<=6);
  for(const [j,f] of samples.entries()){
    validatePixels(f,'standard',video);
    if(video){
      assert(f.time>=0 && f.time<=report.duration && (!j||f.time>samples[j-1].time));
      if(f.repeatOf!==undefined) assert(Number.isInteger(f.repeatOf)&&f.repeatOf>=0&&f.repeatOf<j);
    }
  }
  return {name,sha256,label:file.label,family,report,previous,decision:decide(report).kind};
});
const old=rows.map(r=>({...r,decision:r.previous}));
const summary=summarize(rows);
const pairs=compare(old,rows).rows;
const sourceTable=set=>Object.entries({
  genq:'GPT Image 2',genp:'Nano Banana Pro',genm:'MidJourney',coco:'COCO 2017',
  motiong:'Veo 3.1',motions:'Sora',motionp:'Pika 2.2',sport:'Kinetics Mini',wild:'DAVIS 2017',stock:'Pexels collection'
}).map(([id,label])=>stats(label,set.filter(r=>r.family===id)));
const sources=sourceTable(rows);
assert.equal(sources.reduce((n,r)=>n+r.n,0),rows.length);
// Pick by manifest number, independently of labels or detector output.
const spot=files.filter(r=>{
  const index=Number(r.name.split('-')[1].split('.')[0])-400;
  const limit=r.name.startsWith('genq-')?60:r.name.startsWith('coco-')?12:r.name.endsWith('.mp4')?4:2;
  return index>=0 && index<limit;
});
assert.equal(spot.length,100);
assert.equal(new Set(browser.map(r=>r.name)).size,spot.length);
assert.equal(browser.length,spot.length);
const differences=[];
const browserRows=[];
let peak=0,readings=0;
for(const item of browser){
  const file=spot.find(r=>r.name===item.name);
  assert(file,item.name+' outside browser subset');
  const full=validateRow(replay(item,'1.4'),file,'standard');
  browserRows.push(full);
  const ref=rows.find(r=>r.sha256===full.sha256);
  if(ref.decision!==full.decision) differences.push(item.name);
  const unpack=r=>(r.frames??[r]).flatMap(f=>[...f.measurements,...f.views]).flatMap(m=>[m.primary,m.resaved]);
  const a=unpack(ref.report),b=unpack(full.report);
  assert.equal(a.length,b.length);
  assert.deepEqual(ref.report.frames?.map(f=>f.time),full.report.frames?.map(f=>f.time));
  assert.deepEqual(ref.report.credential,full.report.credential);
  for(const [j,score] of a.entries()){
    peak=Math.max(peak,Math.abs(score-b[j]));
    readings++;
  }
}
// Wilson score intervals stay within [0,1] even for zero false alarms.
// These intervals only describe binomial sampling within these collections.
function rate(row) {
  const count=row.signed+row.high+row.possible;
  const z=1.96, n=row.n, p=count/n;
  const mid=(count+z*z/2)/(n+z*z);
  const half=z*Math.sqrt(n*p*(1-p)+z*z/4)/(n+z*z);
  const percent=x=>(100*Math.max(0,Math.min(1,x))).toFixed(1)+'%';
  return row.group.padEnd(20)+count+'/'+n+'  '+percent(p)+'  ('+percent(mid-half)+' to '+percent(mid+half)+')';
}
const output=['FrameAssay · Standard · rule '+ruleVersion+' · '+files.length+' separate files',
  'Development replay for photos. Only video rules were frozen for these files.',
  'The separate 400-file follow-up below tests the new image rule.',
  'Chrome decoding, sampling and signature checks with native ONNX Runtime on CPU.',
  'No video is counted more than once. Open includes mixed and insufficient results.',
  'Flags include signed AI records, strong signals and possible signals.',
  'Known source collections. These labels cannot establish real-world accuracy.',
  '', 'Standard · current rule','Set                      Total Signed Strong  Poss.    Low   Open',
  lines(summary.totals),'',lines(sources),'','Previous Standard · rule 1.3',lines(summarize(old).totals),'',lines(sourceTable(old)),
  '', 'Paired changes including possible signals'];
for(const row of pairs) {
  output.push(row.group+' · added '+row.inclusive.raised+', cleared '+row.inclusive.cleared);
  assert.deepEqual(row.strict,{raised:0,cleared:0});
}
output.push('','Current flag rates with 95% Wilson intervals, including possible signals.',
  'These intervals do not account for label errors, related scenes or dataset bias.',
  ...[sources[0],...summary.totals].map(rate));
output.push('','Reference files flagged for review');
const flagged=r=>['signed-ai','signed-edit','strong','possible'].includes(r.decision);
output.push(rows.filter(r=>r.label==='camera'&&flagged(r)).map(r=>r.name+' ('+r.decision+')').join(', ')||'None');
output.push('', 'Browser cross-check · '+browser.length+' of these same files, including 60 GPT images.',
  'Same decisions on '+(browser.length-differences.length)+' / '+browser.length+'. Different decisions on '+(differences.join(', ')||'none')+'.',
  'Largest absolute score difference across '+readings+' paired readings on a 0–1 scale: '+peak.toFixed(6),
  'Browser subset · each file is already in the total above',
  lines(summarize(browserRows).totals),lines([sourceTable(browserRows)[0]]));
// Review the second photo rule on its own held-out files. Keep the
// 1,195-file development replay separate, including in the public chart.
const follow=JSON.parse(await read('follow-up-lock.json'));
assert.equal(follow.count,400);
assert.equal(follow.pipeline,pipeline);
assert.equal(follow.policy,policy);
async function verified(name) {
  const raw=await read(name);
  assert.equal(hash(raw),follow.files[name]);
  return name.endsWith('.json')?JSON.parse(raw):raw.trim().split('\n').map(JSON.parse);
}
const photos=await verified('follow-up.json');
const observed=await verified('follow-up.jsonl');
const repeat=await verified('follow-up-browser.jsonl');
assert.equal(photos.length,follow.count);
assert.equal(observed.length,photos.length);
for(const key of ['name','source','sha256']) {
  const normalize=x=>key==='source'?decodeURIComponent(x[key]):x[key];
  const seen=new Set([...known,...files].map(normalize));
  for(const f of photos){
    assert(!seen.has(normalize(f)),'Overlap or duplicate '+key+' on '+f.name);
    seen.add(normalize(f));
  }
}
const check=observed.map(({name,sha256,report,previous,baseline},i)=>{
  const f=photos[i];
  assert.equal(name,f.name);
  assert.equal(sha256,f.sha256);
  assert.equal(report.digest,sha256);
  assert.equal(report.mode,'standard');
  assert.equal(report.kind,'image');
  assert.equal(report.region,undefined);
  assert.notEqual(report.credential.status,'unavailable');
  assert.match(name,/^(coco|genq)-1[01]\d\d\.jpg$/);
  assert.equal(f.label,name.startsWith('genq-')?'synthetic':'camera');
  validatePixels(report,'standard',false);
  return {name,sha256,label:f.label,family:name.split('-')[0],report,previous,baseline,decision:decide(report).kind};
});
const before=check.map(r=>({...r,decision:r.baseline}));
const interim=check.map(r=>({...r,decision:r.previous}));
const changes=compare(before,check).rows;
for(const row of changes) {
  assert.equal(row.n,200);
  assert.deepEqual(row.strict,{raised:0,cleared:0});
}
const sample=photos.filter(r=>Number(r.name.slice(5,9))<(r.label==='camera'?1010:1030));
assert.equal(sample.length,40);
assert.equal(repeat.length,40);
const actual=repeat.map((r,i)=>validateRow(r,sample[i],'standard'));
const changed=actual.filter(r=>{
  const other=check.find(f=>f.sha256===r.sha256);
  assert.deepEqual(r.report.credential,other.report.credential);
  return r.decision!==other.decision;
});
const totals=set=>summarize(set).totals.slice(0,2);
const current=totals(check);
output.push('', 'Separate photo follow-up · 200 GPT Image 2 images and 200 COCO photos',
  'The photo rules were frozen before scoring this set. All AI images here are GPT Image 2.',
  'Set                      Total Signed Strong  Poss.    Low   Open',
  '0.6.0 · rule 1.3',lines(totals(before)),
  'Intermediate · rule 1.4',lines(totals(interim)),
  '0.7.0 · rule '+ruleVersion,lines(current),...current.map(rate),
  ...changes.map(r=>r.group+' · added '+r.inclusive.raised+', cleared '+r.inclusive.cleared+' since 0.6.0'),
  'Reference files flagged: '+(check.filter(r=>r.label==='camera'&&flagged(r)).map(r=>r.name).join(', ')||'none'),
  'Browser repeat · same decisions on '+(actual.length-changed.length)+' / '+actual.length+
    '. Differences: '+(changed.map(r=>r.name).join(', ')||'none'),lines(totals(actual)));
const result={standard:summary.totals,previous:summarize(old).totals,gpt:current,previousGPT:totals(before)};
for(const [name,body] of [['field.txt',output.join('\n')],['field.json',JSON.stringify(result,null,2)]]){
  if(process.argv[2]==='--write') await writeFile('public/'+name,body+'\n');
  else assert.equal(await readFile('public/'+name,'utf8'),body+'\n');
}
console.log(output.join('\n'));
