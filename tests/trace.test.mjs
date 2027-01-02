import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {additionalSignal, combine, texture} from '../experiments/trace/score.mjs';
import {decide} from '../src/policy.ts';

const rows = readFileSync('evaluation/check-08/standard.jsonl','utf8').trim().split('\n').map(JSON.parse);
const heads = JSON.parse(readFileSync('experiments/trace/combined.json'));

test('review hints only supplement completed, inconclusive Standard readings',()=>{
  for (const kind of ['image','video']) {
    const head = heads[kind];
    const {report} = rows.find(r=>r.report.kind===kind && additionalSignal(r.report,r.previous,head));
    assert.equal(decide(report).kind,'mixed');
    for (const decision of ['weak','unknown','strong','signed-camera','signed-ai','possible']) {
      assert.equal(additionalSignal(report,decision,head),false);
    }
    for (const mode of ['extended','lite']) {
      assert.equal(additionalSignal({...report,mode},'mixed',head),false);
    }
    assert.equal(additionalSignal({...report,region:{}},'mixed',head),false);
    const broken = structuredClone(report);
    (broken.frames?.[0]??broken).failed.push('frontier');
    assert.equal(additionalSignal(broken,'mixed',head),false);
    assert.equal(decide(report).kind,'mixed');
  }
});

test('repeated video frames cannot stand in for distinct readings',()=>{
  const {report} = rows.find(r=>r.report.kind==='video');
  const first = report.frames[0];
  assert.equal(combine({...report, frames:[first,first,{...first,repeatOf:0}]}, heads.video),null);
});

test('compact model uses the left branch for equality and rejects malformed vectors',()=>{
  const model = {base:1,cut:3,trees:[[[1,2,1,2],1,4]]};
  const vector = Array(96).fill(2);
  assert.equal(texture(vector,model),-1);
  vector[1] += .01;
  assert.equal(texture(vector,model),2);
  vector[0] = NaN;
  assert.throws(()=>texture(vector,model));
  assert.throws(()=>texture([],model));
});
