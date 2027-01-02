import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { checkExport, equalBytes, exportDirections, explainExport, simulationFinding, simulationSize, simulateSave } from '../src/jpeg.ts';
import { sha256 } from '../src/files.ts';

const png={format:'image/png',width:1024,height:1024,digest:'first'};
const jpg={...png,format:'image/jpeg',digest:'second'};

test('an export direction must lead to a compatible JPEG with no upscaling',()=>{
  const forward={from:'A',to:'B'};
  const reverse={from:'B',to:'A'};
  assert.deepEqual(exportDirections(png,jpg),[forward]);
  assert.deepEqual(exportDirections(jpg,png),[reverse]);
  assert.deepEqual(exportDirections(jpg,{...jpg,digest:'changed'}),[forward,reverse]);
  assert.deepEqual(exportDirections(png,{...jpg,width:512,height:512}),[forward]);
  assert.deepEqual(exportDirections(jpg,jpg),[]);
  assert.deepEqual(exportDirections(png,{...png,digest:'other'}),[]);
  assert.deepEqual(exportDirections(png,{...jpg,width:1025}),[]);
  assert.deepEqual(exportDirections(png,{...jpg,height:480}),[]);
  const large={width:4000,height:4000};
  assert.deepEqual(exportDirections({...png,...large},{...jpg,...large}),[]);
});

test('simulation bounds memory on large camera images without enlarging small ones',async()=>{
  assert.deepEqual(simulationSize(4096,3072),{width:4096,height:3072,resized:false});
  assert.deepEqual(simulationSize(6000,4000),{width:2048,height:1365,resized:true});
  assert.deepEqual(simulationSize(4000,6000),{width:1365,height:2048,resized:true});
  assert.deepEqual(simulationSize(64,16),{width:64,height:16,resized:false});
  const source={file:new File(['ok'],'a.png'),result:png};
  await assert.rejects(simulateSave(source,AbortSignal.abort()),{name:'AbortError'});
});

test('one changed byte in a same-length JPEG prevents a match',async()=>{
  const file=new Uint8Array(await readFile('public/examples/eagle-copy.jpg'));
  assert(equalBytes(file,file.slice()));
  assert(!equalBytes(file,file.subarray(0,file.length-1)));
  for (const i of [0,Math.floor(file.length/2),file.length-1]) {
    const different=file.slice();
    different[i]^=1;
    assert(!equalBytes(file,different));
  }
});

test('cancellation and a changed source are distinct from a negative finding',async()=>{
  const data=new Uint8Array([1,2,3]);
  const a={file:new File([data],'x'),result:png};
  const b={file:new File([data],'y'),result:{...jpg,digest:await sha256(data.buffer)}};
  await assert.rejects(checkExport(a,b,AbortSignal.abort(),assert.fail),{name:'AbortError'});
  await assert.rejects(checkExport(a,b,new AbortController().signal,assert.fail),/changed after inspection/);
  const attempt={from:'A',to:'B',setting:80};
  const [headline,explanation]=explainExport({attempts:[attempt],match:{...attempt,bytes:1024}});
  assert.match(headline,/1,024 bytes/);
  assert.match(explanation,/80/);
  assert.match(explainExport({attempts:[attempt,attempt]})[0],/No exact/);
});

const still=(level,extra={})=>({
  credential:{status:'missing',action:'unspecified'},mode:'standard',
  measurements:['frontier','pe_small'].map(id=>({id,primary:level,resaved:level})),
  views:[],failed:[],limitations:[],...extra
});

test('a skipped or failed scan cannot establish whether a JPEG changed the pixel finding',()=>{
  const ready=still(.94);
  const failed=still(.94,{measurements:ready.measurements.slice(0,1),failed:['pe_small']});
  const small=still(0,{measurements:[],limitations:['Too small.']});
  assert.equal(simulationFinding(ready,failed),'Pixel check incomplete for photo B.');
  assert.equal(simulationFinding(failed,ready),'Pixel check incomplete for photo A.');
  assert.equal(simulationFinding(failed,failed),'Pixel check incomplete for both photos.');
  assert.equal(simulationFinding(small,small),'Too little reliable detail for both photos.');
  assert.equal(simulationFinding(small,failed),'Too little reliable detail for photo A. Pixel check incomplete for photo B.');
});

test('JPEG simulations distinguish completed checks from signed history',()=>{
  const original=still(.94);
  const signed=still(.94,{credential:{status:'trusted',action:'generated'}});
  assert.equal(simulationFinding(original,still(.92)),'The pixel finding stayed the same');
  assert.equal(simulationFinding(original,still(.09)),'The pixel finding changed');
  assert.equal(simulationFinding(still(.6),still(.42)),'Both pixel checks were inconclusive');
  assert.equal(simulationFinding(signed,still(.09)),'Only A retains its signed history');
  assert.equal(simulationFinding(signed,still(.09,{failed:['frontier']})),
    'Only A retains its signed history. Pixel check incomplete for photo B.');
});
