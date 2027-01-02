import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hash, policy, pipeline, recordedPolicy, recordedPipeline, priorPolicy, priorPipeline, litePolicy, litePipeline, initialPhotoPolicy, initialPhotoPipeline } from './fingerprint.mjs';
import { decide, frameMode, modelIDs, pixelDecision, ruleVersion } from '../src/policy.ts';

const manifest=JSON.parse(await readFile('evaluation/holdout.json','utf8'));
const pilot=JSON.parse(await readFile('evaluation/files.json','utf8'));
const devHashes=new Set(pilot.map(r=>r.sha256));
assert.equal(manifest.length,326);
assert.equal(devHashes.size,108);

export function validatePixels(frame,mode,video) {
  assert.deepEqual(frame.failed,[],'At least one pixel model failed');
  // The inspector deliberately abstains before inference when the image
  // has too little detail. Missing model readings otherwise invalidate a run.
  const ids=frame.limitations.length?[]:modelIDs(mode);
  assert.deepEqual(frame.measurements.map(m=>m.id),ids);
  assert.equal(frame.views.length,video||!ids.length?0:2);
  for (const reading of [...frame.measurements,...frame.views]) {
    for (const score of [reading.primary,reading.resaved]) {
      assert(Number.isFinite(score) && score>=0 && score<=1,'Invalid model score');
    }
  }
  return pixelDecision(frame,mode).kind;
}

export function validateRow(row,expected,variant) {
  const jpeg=variant==='jpeg75';
  const mode=jpeg?'standard':variant;
  assert.equal(row.name,expected.name);
  assert.equal(row.sha256,expected.sha256);
  assert(!devHashes.has(row.sha256),'Pilot overlap');
  assert.equal(row.pipeline,pipeline,'This release uses a different pipeline. Re-evaluate it.');
  assert.equal(row.policy,policy);
  assert(Number.isFinite(row.elapsedMs) && row.elapsedMs>=0);
  assert.equal(row.mode,mode);
  assert.equal(row.ruleVersion,ruleVersion);
  assert.equal(row.error,undefined,'An inspection failed');
  const r=row.report;
  if (jpeg) {
    const copy=row.resave;
    assert.equal(copy.quality,.75);
    assert.equal(copy.mime,'image/jpeg');
    assert.equal(r.format,copy.mime);
    assert.equal(r.width,copy.width);
    assert.equal(r.height,copy.height);
    assert(Number.isSafeInteger(copy.bytes) && copy.bytes>0);
    assert.match(copy.sha256,/^[a-f0-9]{64}$/);
    assert.equal(r.digest,copy.sha256);
    assert.equal(r.credential.status,'missing');
  } else {
    assert.equal(row.resave,undefined);
    assert.equal(r.digest,row.sha256);
  }
  assert.equal(r.mode,mode);
  const video=row.name.endsWith('.mp4');
  assert.equal(r.kind,video?'video':'image');
  assert.equal(r.region,undefined,'Expected a whole-file check');
  assert.notEqual(r.credential.status,'unavailable','Signed history check unavailable');
  const frames=video?r.frames:[r];
  if (video) {
    assert(frames.length>0 && frames.length<=(mode==='extended'?12:6));
    for (const [i,frame] of frames.entries()) {
      assert(Number.isFinite(frame.time) && frame.time>=0 && frame.time<=r.duration);
      if (i) assert(frame.time>=frames[i-1].time);
      if (frame.repeatOf!==undefined) {
        assert(Number.isInteger(frame.repeatOf) && frame.repeatOf>=0 && frame.repeatOf<i);
      }
    }
  }
  assert.deepEqual(frames.map(f=>validatePixels(f,video?frameMode(mode):mode,video)),row.frameLabels);
  const decision=decide(r);
  assert.equal(row.decision,decision.kind);
  assert.equal(row.reason,decision.title);
  return {...row,label:expected.label,family:expected.name.split('-')[0]};
}

// Keep the raw browser runs immutable. Only these exact 1.1 measurements
// can be replayed. Fresh runs must match the current pipeline directly.
const recordedRuns = {
  "standard": "5e3756f71845a2b50aafe987c91eaf229d512503d0f446ae90a0e6768308bace",
  "extended": "dc922728efb7753d1eafb7d8db3a46ebfbc0ac694d336a76be9e0dd0315f043b",
  "jpeg75": "ff8d76d22233e6e8e51c81c37cc55e3e2bebbc7a9d15c74223bd02eed6e5374e"
};

export function replay(row,version) {
  const releases={'1.1':[recordedPipeline,recordedPolicy], '1.2':[priorPipeline,priorPolicy], '1.3':[litePipeline,litePolicy],
    '1.4':[initialPhotoPipeline,initialPhotoPolicy]};
  assert(Object.hasOwn(releases,version));
  assert.equal(row.pipeline,releases[version][0]);
  assert.equal(row.policy,releases[version][1]);
  assert.equal(row.ruleVersion,version);
  const report=row.report;
  const result=decide(report);
  const frames=report.kind==='video' ? report.frames : [report];
  const mode=report.kind==='video' ? frameMode(report.mode) : report.mode;
  return {...row,policy,pipeline,ruleVersion,previousDecision:row.decision,
    decision:result.kind,reason:result.title,frameLabels:frames.map(f=>pixelDecision(f,mode).kind)};
}

export async function measurements(mode,file='evaluation/'+mode+'.jsonl') {
  assert(['standard','extended','lite','jpeg75'].includes(mode));
  const files=mode==='jpeg75'?manifest.filter(item=>!item.name.endsWith('.mp4')):manifest;
  const raw=await readFile(file,'utf8');
  const recorded=hash(raw)===recordedRuns[mode];
  const rows=raw.trimEnd().split('\n').map(line=>JSON.parse(line)).map(row=>recorded ? replay(row,'1.1') : row);
  assert.equal(rows.length,files.length);
  assert.equal(new Set(rows.map(r=>r.sha256)).size,files.length);
  return rows.map((row,i)=>validateRow(row,files[i],mode));
}

export const groups = [
  ['AI images','image','synthetic'], ['Photos','image','camera'],
  ['AI videos','video','synthetic'], ['Recordings','video','camera']
];
export const familyNames = {
  coco:'COCO 2017',div:'DIV2K',genm:'MidJourney collection',genp:'Nano Banana Pro',
  genq:'GPT Image 2 collection', motiong:'Veo 3.1',motionp:'Pika 2.2',motions:'Sora',
  sport:'Kinetics Mini',wild:'DAVIS 2017',stock:'Pexels collection'
};
export function stats(group,selected) {
  const count = key => selected.filter(x=>x.decision===key).length;
  const res = {group,n:selected.length,signed:count('signed-ai')+count('signed-edit'),
    high:count('strong'),possible:count('possible'),low:count('weak'),uncertain:count('mixed')+count('unknown')};
  assert.equal(res.signed+res.high+res.possible+res.low+res.uncertain,res.n);
  return res;
}

export const lines = stats=>stats.map(t=>[t.group.padEnd(23), ...[t.n,t.signed,t.high,t.possible,t.low,t.uncertain].map(x=>String(x).padStart(6))].join(' ')).join('\n');

export function summarize(rows) {
  const totals=groups.map(([group,kind,label])=>stats(group,rows.filter(s=>s.report.kind===kind && s.label===label)));
  const families=Object.entries(familyNames).map(([key,group])=>stats(group,rows.filter(s=>s.family===key))).filter(s=>s.n);
  assert.equal(families.reduce((n,s)=>n+s.n,0),rows.length);
  assert.equal(totals.reduce((n,s)=>n+s.n,0),rows.length);
  return {totals,families};
}

// Pair each decision with the standard check of the same source, so an
// unchanged count cannot conceal one added flag and another missed one.
const flagged=(kind,includePossible)=>['signed-ai','signed-edit','strong'].includes(kind) ||
  (includePossible && kind==='possible');
export function movements(original,trial,includePossible) {
  assert.equal(original.length,trial.length);
  let raised=0, cleared=0;
  for (const [i,before] of original.entries()) {
    const after=trial[i];
    assert.equal(after.sha256,before.sha256);
    const a=flagged(before.decision,includePossible),b=flagged(after.decision,includePossible);
    if (!a && b) raised++;
    else if (a && !b) cleared++;
  }
  return {raised,cleared};
}

export function compare(standard,observations) {
  const index=new Map(standard.map(r=>[r.sha256,r]));
  assert.equal(index.size,standard.length);
  const summary=summarize(observations);
  const rows=summary.totals.filter(r=>r.n).map(group=>{
    const [,kind,label]=groups.find(([name])=>name===group.group);
    const after=observations.filter(r=>r.report.kind===kind && r.label===label);
    const before=after.map(r=>index.get(r.sha256));
    assert(before.every(r=>r && r.report.kind===kind && r.label===label),'Each pair needs the same source file and label.');
    return {...group,inclusive:movements(before,after,true),strict:movements(before,after,false)};
  });
  return {rows,families:summary.families.filter(r=>r.n)};
}
