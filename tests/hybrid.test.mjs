import test from 'node:test';
import assert from 'node:assert/strict';
import {readTags} from '../src/metadata.ts';
import {explain} from '../src/evidence.ts';
import {classify} from '../experiments/hybrid/infer.mjs';

const signal=new AbortController().signal;
function box(type,value){
  const buf=Buffer.from(value);
  const size=Buffer.alloc(4);
  size.writeUInt32BE(buf.length+8);
  return Buffer.concat([size,Buffer.from(type),buf]);
}
const packet=kind=>'<x:xmpmeta><rdf:RDF><rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/'+kind+'" xmp:CreatorTool="GPT Image 2"/></rdf:RDF></x:xmpmeta>';
const mp4=content=>readTags(new Blob([box('moov',box('udta',box('XMP_',content)))]),'video/mp4',signal);
test('An explicit generation declaration survives a low visual reading',async()=>{
  const tags=await mp4(packet('trainedAlgorithmicMedia'));
  assert.equal(tags.claim,'generated');
  assert.equal(tags.tool,'GPT Image 2');
  assert.equal(explain(tags,'unclear')[0],'AI generation declared');
  assert.match(explain(tags,'flag')[1],/also flagged/);
  assert.equal(explain(tags,'unclear',{status:'trusted',action:'generated'})[0],'Signed as AI-generated');
  assert.equal(explain(tags,'flag',{status:'trusted',action:'camera'})[0],'Conflicting evidence');
  assert.equal(explain(tags,'unclear',{status:'trusted',action:'edited'})[0],'Signed record of AI editing');
});
test('The software tag, AI editing and AI creation stay separate',async()=>{
  const edited=await mp4(packet('compositeWithTrainedAlgorithmicMedia'));
  assert.equal(edited.claim,'edited');
  const tags=await mp4(packet('digitalCapture'));
  assert.equal(explain(tags,'unclear')[0],'AI tool named in metadata');
  assert.equal(explain(tags,'unclear',{status:'untrusted',action:'generated'})[0],'AI tool named in metadata');
  const conflicting=await mp4(packet('trainedAlgorithmicMedia')+packet('compositeWithTrainedAlgorithmicMedia'));
  assert.equal(conflicting.claim,'conflict');
});
test('A prompt, arbitrary media payload or invalid box cannot identify a generator',async()=>{
  const fake=await readTags(new Blob([box('mdat',packet('trainedAlgorithmicMedia'))]),'video/mp4',signal);
  assert.equal(fake.claim,'none');
  assert.equal(fake.tool,undefined);
  const malformed=await readTags(new Blob([Buffer.from([255,255,255,255]),'moov']),'video/mp4',signal);
  assert.equal(malformed.partial,true);
  const caption=await mp4('<x:xmpmeta>caption about GPT Image 2 and Midjourney</x:xmpmeta>');
  assert.equal(caption.tool,undefined);
  assert.equal(explain(caption,'unclear')[0],'Inconclusive');
});
test('The JPEG parser stops before image data and handles cancellation',async()=>{
  const data=Buffer.from('http://ns.adobe.com/xap/1.0/\0'+packet('trainedAlgorithmicMedia'));
  const n=Buffer.alloc(2);n.writeUInt16BE(data.length+2);
  const file=new Blob([Buffer.from([255,216,255,225]),n,data]);
  assert.equal((await readTags(file,'image/jpeg',signal)).claim,'generated');
  await assert.rejects(()=>readTags(file,'image/jpeg',AbortSignal.abort()));
  const fake=new Blob([Buffer.from([255,216,255,218]),n,data]);
  assert.equal((await readTags(fake,'image/jpeg',signal)).claim,'none');
});
test('A review never counts as a detection',()=>{
  const model={base:0,review:1,cut:2,size:1,trees:[[[0,1,1,2],1,2]]};
  assert.equal(classify([1],model),'review');
  assert.equal(classify([2],model),'flag');
  assert.throws(()=>classify([NaN],model));
});
