import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { identify, container, validate, maxBytes, maxVideoBytes } from '../src/files.ts';
import { cornerHint, limitations } from '../src/visual.ts';
import { describe, distance, intervals, select } from '../src/sample.ts';

test('recognizes real formats regardless of filenames',async()=>{
  for(const [name,type] of [['fox.jpg','image/jpeg'],['eagle.png','image/png'],['leopard.mp4','video/mp4']]){
    const file=new File([await readFile('public/examples/'+name)],'not-a-picture.txt',{type:'text/plain'});
    assert.equal((await validate(file)).format,type);
  }
  await assert.rejects(validate(new File(['this is plain text'],'test.mp4',{type:'video/mp4'})));
});
test('rejects malformed, oversized and animated images before decoding',async()=>{
  const input=Buffer.from(await readFile('public/examples/study.png'));
  assert.throws(()=>identify(input.subarray(0,32)));
  input.writeUInt32BE(32000000,16);
  assert.throws(()=>identify(input),/megapixels/);
  input.write('acTL',37);
  assert.throws(()=>identify(input),/Animated/);
  await assert.rejects(validate(new File([],'empty.png')),/empty/);
  const large = {size:maxBytes+1,slice:()=>new Blob([input.subarray(0,64)])};
  await assert.rejects(validate(large),/20 MB/);
  const clip=await readFile('public/examples/leopard.mp4');
  await assert.rejects(validate({size:maxVideoBytes+1,slice:()=>new Blob([clip.subarray(0,64)])}),/150 MB/);
});
test('WebP headers use little endian sizes, animated WebP never counts as one frame',()=>{
  const b=Buffer.alloc(30);
  b.write('RIFF'); b.write('WEBPVP8X',8); b.writeUInt32LE(10,16);
  b.writeUIntLE(511,24,3); b.writeUIntLE(767,27,3);
  assert.deepEqual(identify(b),{width:512,height:768,format:'image/webp'});
  b[20]=2;
  assert.throws(()=>identify(b),/Animated/);
  assert.throws(()=>identify(b.subarray(0,25)),/damaged/);
});
test('MP4, MOV and WebM detection excludes HEIC images',()=>{
  const b=Buffer.alloc(64); b.write('ftypisom',4);
  assert.equal(container(b),'video/mp4');
  b.write('qt  ',8);assert.equal(container(b),'video/quicktime');
  b.write('heic',8);assert.equal(container(b),undefined);
  b.writeUInt32BE(0x1a45dfa3);assert.equal(container(b),'video/webm');
});
test('sampling stays in bounds even on very short clips and never exceeds the cap',()=>{
  for(const d of [.001,.2,.5,1,10,600])for(const more of [true,false]){
    const times=intervals(d,more);
    assert(times.length<=(more?12:6));
    assert(times.flat().every((x,i,a)=>x>0 && x<d && (!i||x>a[i-1])));
  }
  for (const d of [0,-1,Infinity,NaN,601])assert.throws(()=>intervals(d,true));
});
test('frame sampling uses scene information independent of classifier results',()=>{
  const pixels = new Uint8ClampedArray(32*18*4);
  const a=describe(pixels,.2);
  pixels.fill(160);
  const b=describe(pixels,.4);
  assert.equal(distance(b,b),0);
  assert.equal(distance(a,b),160);
  assert.equal(select([a,b],a),b);
  assert.throws(()=>select([]));
});
test('transparent, small and flat images are limited',()=>{
  const flat=new Uint8ClampedArray(144*144*4);
  assert(limitations(flat,180,180).length>=3);
  assert(limitations(flat.fill(150),900,270).length>=2);
});
test('visible corner check distinguishes a four-point mark from a circle and a blank tile',()=>{
  const size=160;
  const tile=new Uint8ClampedArray(size*size*4);
  assert.equal(cornerHint(tile,size),null);
  for (const shape of ['circle','plus','diamond','square','mark']){
    tile.fill(30);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const dx=Math.abs(x-118)/22,dy=Math.abs(y-120)/22;
      if(dx<=1 && dy<=1 && (shape==='circle'? Math.hypot(dx,dy)<1 :
          shape==='plus'? Math.min(dx,dy)<.18 : shape==='diamond'? dx+dy<1 :
          shape==='square' || Math.hypot(1-dx,1-dy)>=1)){
        tile.fill(230,4*(y*size+x),4*(y*size+x)+3);
      }
    }
    const result=cornerHint(tile,size);
    if(shape!=='mark') assert.equal(result,null,shape);
    else assert(result && Math.abs(result.x+result.width/2-118/160)<.05);
  }
});
