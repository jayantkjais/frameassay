import {browserTest} from '../../tests/support.mjs';
import {build} from 'esbuild-wasm';
import {readFile,appendFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [manifest,dir,out]=process.argv.slice(2);
const {outputFiles}=await build({stdin:{contents:"export {readTags} from './src/metadata.ts'; export {validate} from './src/files.ts';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm'});
const source=outputFiles[0].text;
const queue=JSON.parse(await readFile(manifest));
await browserTest(async({url,browser})=>{
  async function run(){
    const page=await browser.newPage();
    await page.route(url+'app.js',r=>r.fulfill({contentType:'application/javascript',body:source}));
    await page.goto(url);
    while(queue.length){
      const {name,sha256}=queue.shift();
      assert.match(name,/^[\w-]+\.(mp4|png|jpg)$/);
      const media=resolve(dir,name);
      assert.equal(createHash('sha256').update(await readFile(media)).digest('hex'),sha256);
      await page.setInputFiles('#choose',media);
      const tags=await page.evaluate(async()=>{
        const {readTags,validate}=await import('./app.js');
        const picker=document.querySelector('#choose'),file=picker.files[0];
        picker.value='';
        const info=await validate(file);
        return readTags(file,info.format,new AbortController().signal);
      });
      await appendFile(out,JSON.stringify({sha256,tags})+'\n');
    }
    await page.close();
  }
  await Promise.all(Array.from({length:3},()=>run()));
});
