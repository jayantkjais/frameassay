// Usage: node experiments/patches/extract.mjs manifest.json media-directory output.jsonl
import { browserTest } from '../../tests/support.mjs';
import { readFile,appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from '../../scripts/fingerprint.mjs';
import assert from 'node:assert/strict';
const [manifest,dir,out]=process.argv.slice(2);
const rows=JSON.parse(await readFile(manifest));
const done=new Set((await readFile(out,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line).sha256));
await browserTest(async({url,browser})=>{
  const page=await browser.newPage();
  const module=await readFile(new URL('./features.mjs',import.meta.url));
  await page.route(url+'app.js',r=>r.fulfill({contentType:'application/javascript',body:module}));
  await page.goto(url);
  for (const {name,sha256} of rows) {
    if(done.has(sha256)) continue;
    assert.match(name,/^[\w-]+\.(mp4|jpg|png)$/);
    const path=resolve(dir,name);
    assert.equal(hash(await readFile(path)),sha256);
    await page.setInputFiles('#choose',path);
    const values=await page.evaluate(async video=>{
      const {measure}=await import('./app.js');
      const input=document.querySelector('#choose');
      const file=input.files[0];
      input.value='';
      if(!video){
        const img=await createImageBitmap(file);
        try {return [await measure(img,img.width,img.height)]} finally {img.close()}
      }
      const v=document.createElement('video');
      v.muted=true;
      const ready=event=>new Promise((ok,fail)=>{
        v.addEventListener(event,ok,{once:true});
        v.onerror=fail;
      });
      const loaded=ready('loadedmetadata');
      v.src=URL.createObjectURL(file);
      try {
        await loaded;
        const frames=[];
        for(const fraction of [.12,.38,.62,.88]){
          const at=ready('seeked');
          v.currentTime=fraction*v.duration;
          await at;
          frames.push(await measure(v,v.videoWidth,v.videoHeight));
        }
        return frames;
      } finally {
        URL.revokeObjectURL(v.src);
        v.removeAttribute('src');
        v.load();
      }
    },name.endsWith('.mp4'));
    await appendFile(out,JSON.stringify({sha256,values})+'\n');
    done.add(sha256);
    if(done.size%40===0) console.log(done.size);
  }
});
