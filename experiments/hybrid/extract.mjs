import {browserTest} from '../../tests/support.mjs';
import {build} from 'esbuild-wasm';
import {readFile,appendFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [manifest,dir,out]=process.argv.slice(2);
const {outputFiles}=await build({entryPoints:['experiments/hybrid/video.mjs'],bundle:true,write:false,format:'esm'});
const source=outputFiles[0].text;
const version=createHash('sha256').update(source).digest('hex');
const prior=await readFile(out,'utf8').catch(e=>{if(e.code!=='ENOENT') throw e;return ''});
const done=new Set(prior.trim().split('\n').filter(Boolean).map(line=>{
  const row=JSON.parse(line);
  assert.equal(row.version,version);
  return row.sha256;
}));
const queue=JSON.parse(await readFile(manifest)).filter(r=>r.name.endsWith('.mp4')&&!done.has(r.sha256));
await browserTest(async({url,browser})=>{
  async function run(){
    const page=await browser.newPage();
    await page.route(url+'app.js',r=>r.fulfill({contentType:'application/javascript',body:source}));
    await page.goto(url);
    while(queue.length){
      const {path,name,sha256}=queue.shift();
      assert.match(name,/^[\w-]+\.mp4$/);
      const media=path??resolve(dir,name);
      assert.equal(createHash('sha256').update(await readFile(media)).digest('hex'),sha256);
      await page.setInputFiles('#choose',media);
      const result=await page.evaluate(async()=>{
        const {videoVector}=await import('./app.js');
        const picker=document.querySelector('#choose'),file=picker.files[0];
        picker.value='';
        try{return {vector:await videoVector(file,AbortSignal.timeout(30000))}}
        catch(e){return {error:e.message}}
      });
      await appendFile(out,JSON.stringify({sha256,version,...result})+'\n');
      if(result.error) console.log(name,result.error);
      done.add(sha256);
      if(done.size%100===0) console.log(done.size);
    }
    await page.close();
  }
  await Promise.all(Array.from({length:4},()=>run()));
});
