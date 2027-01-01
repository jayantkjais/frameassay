import assert from 'node:assert/strict';
import test from 'node:test';
import { matchingFiles, mediaDigest, readReferences, references } from '../src/match.ts';
import { maxVideoBytes } from '../src/files.ts';

const d='e'.repeat(64), e='4'.repeat(64);
const make=(digest=d)=>({schema:'frameassay/v1',kind:'image',report:{digest}});
const pair=(a,b)=>({schema:'frameassay/comparison/v1',A:{inspection:a},B:{inspection:b}});

test('only extracts known SHA-256 fields and supplies its own labels',async()=>{
  const sample={...make(),title:'fake decision',source:'example',report:{digest:d,region:{},label:'unverified'}};
  assert.deepEqual(references(sample),[{label:'Full file for the selected area',digest:d}]);
  assert.deepEqual(references({...make(),kind:'video'}),[{label:'Video',digest:d}]);
  const frame=references({...make(),extractedFrom:{videoSha256:e,time:1}});
  assert.deepEqual(matchingFiles(frame,e),['Source video']);
  assert.deepEqual(matchingFiles(frame,d),['Extracted frame']);
  const copy=references({...make(),simulation:{sourceSha256:e}});
  assert.deepEqual(matchingFiles(copy,d),['Simulated JPEG']);
  assert.deepEqual(matchingFiles(copy,e),['Source photo']);
  const history={schema:'frameassay/signed-history/v1',digest:e};
  const file=new Blob([JSON.stringify(history)]);
  assert.deepEqual(await readReferences(file),[{label:'File checked for signed history',digest:e}]);
});

test('matches A, B, both or neither without accepting an imported verdict',()=>{
  const both=pair(make(),make());
  const separate=references({...pair(make(),make(e)),comparison:{matchingBytes:true}});
  assert.deepEqual(matchingFiles(separate,d),['Photo A']);
  assert.deepEqual(matchingFiles(separate,e),['Photo B']);
  assert.deepEqual(matchingFiles(references(both),d),['Photo A','Photo B']);
  assert.deepEqual(matchingFiles(references(both),e),[]);
});

test('rejects malformed, unsupported or oversized documents before matching',async()=>{
  for (const data of [null,[],{},make('fake'),make('A'.repeat(64)),make(d+'x'),make(d+'\n'),
    {schema:'frameassay/v2',report:{digest:d}},
    {schema:'frameassay/v1',kind:'image',report:null},
    {...make(),extractedFrom:{}},pair(make(),null),pair(make(),pair(make(),make())),
    pair(make(),{...make(e),kind:'video'}),pair(make(),{...make(),report:{digest:d,region:{}}})]) {
    assert.throws(()=>references(data),/JSON report/);
  }
  for (const file of [new Blob([]),new Blob(['<html>']),new Blob([new Uint8Array(1048577)])]) {
    await assert.rejects(readReferences(file),/JSON/);
  }
});

test('digest uses the bytes alone and rejects unsupported lengths',async()=>{
  const a=new File(['same'],'a.png'), b=new File(['same'],'b.mp4');
  assert.equal(await mediaDigest(a),await mediaDigest(b));
  assert.notEqual(await mediaDigest(a),await mediaDigest(new File(['same '],'a.png')));
  await assert.rejects(mediaDigest(new Blob([])),/nonempty/);
  await assert.rejects(mediaDigest({size:maxVideoBytes+1}),/150 MB/);
});
