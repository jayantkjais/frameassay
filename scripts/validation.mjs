// Re-score identical inputs for all modes. The picture models run independently,
// so smaller modes reuse only their own measurements. Six and twelve-frame
// video sampling select different times and require separate browser runs.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {decide,modelIDs,ruleVersion} from '../src/policy.ts';
import {hash,pipeline} from './fingerprint.mjs';
import {compare,lines,replay,summarize,validateRow} from './measurements.mjs';

const read=path=>readFile('evaluation/'+path,'utf8');
const fromJson=async path=>JSON.parse(await read(path));
const manifest=await fromJson('check-06/sources.json');
assert.equal(hash(await read('check-06/sources.json')),'f6dace474a6f0001a967fe6043ea309dc9dc968bc81e1a77347a97ec464e4f19','Check source labels');
const known=(await Promise.all(['files.json','holdout.json','check-05/sources.json'].map(fromJson))).flat();
const raw=await read('check-06/readings.jsonl');
const runs=raw.trimEnd().split('\n').map(JSON.parse);
assert.equal(hash(raw),'c0627bdea1a5ff74a5c7a0ab7a7843109a8fc04962ea4c453b556c7da5d70dc3','Check the archived measurements');
assert.equal(manifest.length,336);
assert.equal(runs.length,manifest.length);
for(const field of ['source','sha256','name']) {
  const seen=new Set(known.map(r=>r[field]));
  for(const r of manifest){
    assert(!seen.has(r[field]),'Duplicate '+field+' in follow-up');
    seen.add(r[field]);
  }
}

function subset(report,mode) {
  const ids=modelIDs(mode);
  const restrict=f=>({...f,measurements:f.measurements.filter(m=>ids.includes(m.id))});
  if(report.kind==='image') return {...restrict(report),mode};
  assert.equal(mode,'lite');
  assert.equal(report.mode,'standard');
  return {...report,mode,frames:report.frames.map(restrict)};
}

const standard=[],extended=[],lite=[],oldStandard=[],oldExtended=[];
for (const [i,entry] of runs.entries()) {
  const {rows,standardBaseline,...base}=entry;
  const expected=manifest[i];
  const video=expected.name.endsWith('.mp4');
  assert.deepEqual(rows.map(r=>r.mode),video?['standard','extended']:['extended']);
  const fresh=rows.map(r=>validateRow(replay({...base,...r},'1.2'),expected,r.mode));
  const wide=fresh.at(-1);
  const small=video?fresh[0].report:subset(wide.report,'standard');
  if(video) {
    for (const key of ['width','height','duration','digest','credential']) {
      assert.deepEqual(wide.report[key],small[key]);
    }
    assert.equal(standardBaseline,fresh[0].previousDecision);
  }
  const record=report=>({name:base.name,sha256:base.sha256,family:wide.family,label:wide.label,
    report,decision:decide(report).kind});
  standard.push(record(small));
  extended.push(record(wide.report));
  lite.push(record(subset(small,'lite')));
  oldStandard.push({...record(small),decision:standardBaseline});
  oldExtended.push({...record(wide.report),decision:wide.previousDecision});
}
// Independently run Lite on the first item from each dataset. Check the
// complete readings, including frame timestamps and the compression pass.
const direct=await read('check-06/lite.jsonl');
assert.equal(hash(direct),'7cfb58867b1685e9962bf73640a407e71a27b4b505901aea7b3c4b522ef2ab5f','Check Lite spot measurements');
const checks=direct.trimEnd().split('\n').map(JSON.parse);
const sample=manifest.filter(r=>r.name.includes('-000.'));
assert.equal(sample.length,8);
assert.equal(checks.length,sample.length);
for (const [i,row] of checks.entries()){
  const verified=validateRow(replay(row,'1.3'),sample[i],'lite');
  const derived=lite.find(r=>r.sha256===verified.sha256);
  assert.equal(verified.decision,derived.decision);
  assert.deepEqual(verified.report,derived.report,verified.name);
}
const main=summarize(standard);
assert.deepEqual(main.totals.map(g=>g.n),[120,120,48,48]);
const summary={standard:main.totals,extended:compare(standard,extended).rows,lite:compare(standard,lite).rows};
const output=['FrameAssay · rule '+ruleVersion+' · 336 separate files',
  'Decision pipeline '+pipeline,
  '120 generated images, 120 reference photos, 48 generated clips, 48 recordings.',
  'Each source counts once per mode. Unknown and mixed results stay in the denominator.',
  'The tests use the same source families as development. Labels may be wrong.',
  'Lite and Standard use subsets of the same measured scores. The 12-frame',
  'video runs use different timestamps. Model scores are not probabilities.'];
for(const [label,rows] of Object.entries({Standard:standard,Extended:extended,Lite:lite,'Previous Standard':oldStandard,'Previous Extended':oldExtended})){
  const {totals,families}=summarize(rows);
  output.push('',label,'Set                      Total Signed Strong  Poss.    Low   Open',
    lines(totals),'',lines(families.filter(f=>f.n)));
  const flagged=rows.filter(r=>r.label==='camera'&&['strong','possible','signed-ai','signed-edit'].includes(r.decision));
  output.push('Flagged reference files · '+(flagged.map(f=>f.name).join(', ')||'none'));
  for(const media of ['image','video']){
    const invalid=rows.filter(r=>r.decision==='unknown'&&r.report.kind===media);
    output.push('Insufficient evidence ('+media+') · '+invalid.filter(r=>r.label==='synthetic').length+' generated, '+invalid.filter(r=>r.label==='camera').length+' reference');
  }
}
output.push('', 'Changes from rule 1.2 to rule 1.3, paired by file',
  'Flags include signed AI, strong signals and possible signals.',
  'Added and cleared are counts of files, not differences in model scores.');
for(const [mode,before,after] of [['Standard',oldStandard,standard],['Extended',oldExtended,extended]]) {
  output.push('',mode);
  for(const row of compare(before,after).rows){
    const {raised,cleared}=row.inclusive;
    output.push(row.group.padEnd(22)+' added '+raised+' / cleared '+cleared);
    // The new rule can supply a lead, never promote it to strong evidence.
    assert.deepEqual(row.strict,{raised:0,cleared:0});
  }
}
for(const [file,body] of [['validation.json',JSON.stringify(summary,null,2)],['validation.txt',output.join('\n')]]){
  const path='public/'+file;
  if(process.argv[2]==='--write') await writeFile(path,body+'\n');
  else assert.equal(await readFile(path,'utf8'),body+'\n','Recalculate '+path);
}
console.log(output.join('\n'));
