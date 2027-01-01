import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { dimensions, differences, describePreview } from '../src/differences.ts';
import { hash, pipeline } from '../scripts/fingerprint.mjs';
import { decide, ruleVersion } from '../src/policy.ts';
import { readModel } from '../src/weights.ts';

test('examples match actual files, policy and the measured pipeline',async()=>{
  const report=JSON.parse(await readFile('public/examples/reports.json','utf8'));
  assert.equal(report.pipeline,pipeline);
  const names=['fox.jpg','eagle.png','eagle-copy.jpg','study.png','astronaut.png','leopard.mp4'];
  assert.deepEqual(Object.keys(report.records).sort(),names.sort());
  for (const [name,{result,decision,policy,thumbnails}] of Object.entries(report.records)) {
    assert.equal(policy,ruleVersion);
    assert.equal(hash(await readFile('public/examples/'+name)),result.digest);
    assert.equal(decide(result).kind,decision);
    assert.equal(result.mode,'standard');
    assert.equal(thumbnails.length,result.frames?.length??0);
    assert(thumbnails.every(s=>s.startsWith('data:image/jpeg;base64,')));
  }
  assert.equal(report.records['eagle.png'].decision,'signed-ai');
  assert.equal(report.records['eagle-copy.jpg'].result.credential.status,'missing');
  assert.equal(report.records['eagle-copy.jpg'].decision,'mixed');
});

test('difference metric excludes alpha and applies display gain only to output',()=>{
  const a=new Uint8ClampedArray([20,60,240,255,10,20,30,255]);
  const b=new Uint8ClampedArray([20,55,20,128,5,30,30,255]);
  const {mean,overlay}=differences(a,b);
  assert.equal(mean,240/6);
  assert.equal(differences(b,a,0).mean,mean);
  assert.deepEqual([...overlay],[0,30,255,255,30,60,0,255]);
  assert.equal(differences(a,a).mean,0);
  assert.throws(()=>differences(a,b.subarray(0,4)));
  assert.throws(()=>differences(a.subarray(0,1),b.subarray(0,1)));
});
test('do not invent a zero difference when a measurement is unavailable',()=>{
  const given=meanAbsoluteRGB=>describePreview({status:'measured',width:512,height:324,meanAbsoluteRGB});
  assert.match(given(0),/0\.00 out of 255/);
  assert.match(given(.00002),/under 0\.01/);
  assert.match(given(1.714),/1\.71/);
  assert.match(describePreview({status:'identical'}),/Same file/);
  assert.match(describePreview({status:'different-shape'}),/aspect ratios/);
  assert.match(describePreview({status:'unavailable'}),/could not/);
  for (const status of ['different-shape','identical','unavailable']) {
    assert.doesNotMatch(describePreview({status}),/out of 255/);
  }
});

test('only compare aligned aspect ratios and bound preview memory',()=>{
  assert.deepEqual(dimensions(2048,1024,1024,512),{width:512,height:256,aligned:true});
  assert.equal(dimensions(400,600,100,100).aligned,false);
  assert.deepEqual(dimensions(1200,1600,300,400),{width:384,height:512,aligned:true});
  assert.equal(dimensions(1000,1000,1001,1000).aligned,true);
});

test('weight loading rejects corrupt bytes and retries with a fresh response',async t=>{
  const body=new Uint8Array([1,2,7,9]);
  const model={id:'sample',bytes:body.length,name:'test model',sha256:hash(body)};
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push([url,options]);
    return new Response(calls.length===1?new Uint8Array(4):body);
  });
  const messages=[];
  assert.deepEqual(await readModel(model,text=>messages.push(text)),body);
  assert.equal(calls.length,2);
  assert.equal(calls[0][1].credentials,'omit');
  assert.equal(calls[1][1].cache,'reload');
  assert(messages.includes('Retrying test model'));
  assert.equal(calls[0][0].searchParams.get('v'),model.sha256.slice(0,16));
});

test('overlong, short and inaccessible weights fail closed in bounded attempts',async t=>{
  const model={id:'sample',bytes:4,name:'test model',sha256:hash(new Uint8Array(4))};
  let n=0;
  t.mock.method(globalThis,'fetch',async()=>{
    const i=n++;
    return i<2?new Response(new Uint8Array(5)):i<4?new Response(new Uint8Array(3)):new Response(null,{status:503});
  });
  for(const error of [/size/,/integrity/,/downloaded/]) await assert.rejects(readModel(model,()=>{}),error);
  assert.equal(n,6);
});
