import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dependencyHash,hash} from '../scripts/fingerprint.mjs';
import {measurements,validateRow,compare,movements} from '../scripts/measurements.mjs';

const data = name => readFile('evaluation/'+name,'utf8');
const [standard,jpeg,extended]=await Promise.all(['standard','jpeg75','extended'].map(m=>measurements(m)));

test('an unchanged count can hide one new flag and one lost flag',()=>{
  const a=[{sha256:'a',decision:'possible'},{sha256:'b',decision:'weak'}];
  const b=[{sha256:'a',decision:'mixed'},{sha256:'b',decision:'strong'}];
  assert.deepEqual(movements(a,b,true),{raised:1,cleared:1});
  assert.deepEqual(movements(a,b,false),{raised:1,cleared:0});
  assert.throws(()=>movements(a,b.reverse(),true));
  assert.throws(()=>movements(a,[],false));
});

test('scores, digest, views and mode must match the recorded pipeline',()=>{
  const sample=standard.find(r=>r.report.views?.length===2);
  for(const mutate of [
    r=>r.pipeline='new',r=>r.name='swapped',r=>r.report.digest='0'.repeat(64),
    r=>r.report.measurements[0].primary=undefined,r=>r.report.measurements.pop(),
    r=>r.report.views[1].resaved=NaN,r=>r.report.views[0].primary=1.1,
    r=>r.report.failed.push('frontier'),r=>r.frameLabels.pop(),r=>r.decision='invented',
    r=>r.report.mode='extended',r=>r.report.credential.status='unavailable'
  ]) {
    const modified=structuredClone(sample);
    mutate(modified);
    assert.throws(()=>validateRow(modified,sample,'standard'));
  }
  assert.throws(()=>validateRow(sample,sample,'extended'));
});

test('new JPEG bytes are checked independently and linked to the original',()=>{
  const sample=jpeg[0];
  assert.equal(sample.report.digest,sample.resave.sha256);
  assert.notEqual(sample.sha256,sample.resave.sha256);
  assert.equal(new Set(jpeg.map(r=>r.report.digest)).size,250);
  for (const mutate of [r=>r.resave.quality=0.8,r=>r.resave.bytes=0,r=>r.resave.width++,
    r=>r.resave.sha256=r.sha256,r=>r.report.digest=r.sha256,r=>r.report.credential.status='trusted']) {
    const copy=structuredClone(sample);
    mutate(copy);
    assert.throws(()=>validateRow(copy,sample,'jpeg75'));
  }
  assert.throws(()=>validateRow(sample,sample,'standard'));
  const wrong=structuredClone(sample);
  wrong.label=wrong.label==='camera'?'synthetic':'camera';
  assert.throws(()=>compare(standard,[wrong]));
});

test('video frame times and repeats stay within the clip',()=>{
  const video=extended.find(r=>r.report.kind==='video');
  for (const mutate of [f=>f.time=-.1,f=>f.time=Infinity,f=>f.repeatOf=0]) {
    const copy=structuredClone(video);
    mutate(copy.report.frames[0]);
    assert.throws(()=>validateRow(copy,video,'extended'));
  }
});

test('version labels are independent of dependency changes',async()=>{
  const witness=await data('measured-lock.json');
  const app=JSON.parse(await readFile('package.json','utf8'));
  const lock=JSON.parse(await readFile('package-lock.json','utf8'));
  const fingerprint=()=>dependencyHash(JSON.stringify(lock),witness,app);
  assert.equal(fingerprint(),hash(witness));
  app.version=lock.version=lock.packages[''].version='9.0.0';
  assert.equal(fingerprint(),hash(witness));
  lock.packages['node_modules/onnxruntime-web'].integrity='unmeasured';
  assert.notEqual(fingerprint(),hash(witness));
  lock.version='unexpected';
  assert.throws(fingerprint);
});

test('counts for every labelled group reconcile for both thresholds',()=>{
  for(const rows of [extended,jpeg]){
    const {rows:result}=compare(standard,rows);
    const control=compare(standard,standard).rows;
    for (const entry of result){
      const before=control.find(r=>r.group===entry.group);
      assert.equal(entry.n,before.n);
      const strictChange=entry.signed+entry.high-before.signed-before.high;
      assert.equal(strictChange,entry.strict.raised-entry.strict.cleared);
      assert.equal(strictChange+entry.possible-before.possible,entry.inclusive.raised-entry.inclusive.cleared);
    }
  }
});

test('replay isolates changed decisions and makes lost detections visible',()=>{
  const changes=rows=>rows.filter(r=>r.previousDecision!==r.decision)
    .map(r=>[r.label,r.previousDecision,r.decision]);
  assert.deepEqual(changes(standard),[]);
  assert.deepEqual(changes(extended),Array(5).fill(['synthetic','mixed','possible']));
  assert.deepEqual(changes(jpeg),[['camera','possible','mixed'],['synthetic','possible','mixed']]);
});

async function checks(name) {
  const file=await data('check-05/'+name+'.jsonl');
  return file.trimEnd().split('\n').map(line=>JSON.parse(line));
}

test('every revised flag is reproducible from a fresh inspection',async()=>{
  for (const [mode,rows] of [['extended',extended],['jpeg75',jpeg]]) {
    const changed=rows.filter(r=>r.previousDecision!==r.decision);
    const reruns=await checks('changed-'+mode);
    assert.deepEqual(reruns.map(r=>r.sha256).sort(),changed.map(r=>r.sha256).sort());
    for (const row of reruns) {
      const expected=changed.find(r=>r.sha256===row.sha256);
      validateRow(row,expected,mode);
      assert.equal(row.decision,expected.decision);
      assert.deepEqual(row.report.measurements,expected.report.measurements);
      assert.deepEqual(row.report.views,expected.report.views);
      assert.equal(row.report.digest,expected.report.digest);
    }
  }
});

test('the follow-up uses distinct files and identical inputs for both modes',async()=>{
  const sources=JSON.parse(await data('check-05/sources.json'));
  const earlier=[...JSON.parse(await data('files.json')),...JSON.parse(await data('holdout.json'))];
  assert.equal(sources.length,12);
  assert.equal(sources.filter(r=>r.label==='camera').length,6);
  assert.equal(sources.filter(r=>r.label==='synthetic').length,6);
  for (const key of ['sha256','source']) {
    const seen=new Set(earlier.map(r=>r[key]));
    for (const item of sources) {
      assert(!seen.has(item[key]));
      seen.add(item[key]);
    }
  }
  for (const mode of ['standard','extended']) {
    const rows=await checks(mode);
    assert.equal(rows.length,sources.length);
    const results=rows.map((row,i)=>validateRow(row,sources[i],mode));
    const flags=results.filter(r=>['signed-ai','strong','possible'].includes(r.decision));
    assert.equal(flags.filter(r=>r.label==='camera').length,0);
    assert.equal(flags.filter(r=>r.label==='synthetic').length,mode==='standard'?4:2);
  }
});
