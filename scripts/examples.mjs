// Regenerate fast, offline walkthroughs from the five distributed originals.
// User-selected files always take the live analysis path, even on a hash match.
import { build } from 'esbuild-wasm';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { browserTest } from '../tests/support.mjs';
import { hash, pipeline } from './fingerprint.mjs';

const media = ['fox.jpg', 'study.png', 'leopard.mp4', 'astronaut.png', 'eagle.png'];
const destination = new URL('../public/examples/', import.meta.url);
await browserTest(async ({url, browser}) => {
  const page = await browser.newPage({reducedMotion:'reduce'});
  // The UI refuses stale example reports. Boot the same analyzer without
  // the UI so a new policy can regenerate them from the original files.
  const entry=await build({
    stdin:{contents:"export {analyze} from './src/analyze.ts'; export {decide,ruleVersion} from './src/policy.ts';",resolveDir:process.cwd()},
    format:'esm',bundle:true,target:'es2022',write:false
  });
  await page.route(url+'app.js',route=>route.fulfill({
    contentType:'application/javascript',body:entry.outputFiles[0].text
  }));
  await page.goto(url);
  const records = {};
  // Save a conventional JPEG of our licensed demo image, then classify that
  // exact file. Browsers can produce slightly different JPEGs at the same setting.
  const data = await page.evaluate(async () => {
    const bitmap = await createImageBitmap(await (await fetch('./examples/eagle.png')).blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0);
    bitmap.close();
    return canvas.toDataURL('image/jpeg',.75).split(',')[1];
  });
  await writeFile(new URL('eagle-copy.jpg',destination),Buffer.from(data,'base64'));
  const copy = await page.evaluate(async data => {
    const {analyze, decide, ruleVersion} = await import('./app.js');
    const encoded = Uint8Array.from(atob(data), s=>s.charCodeAt(0));
    const file = new File([encoded],'eagle-copy.jpg',{type:'image/jpeg'});
    const result = await analyze(file,{signal:new AbortController().signal,mode:'standard',update(){}});
    return {result,decision:decide(result).kind,policy:ruleVersion,thumbnails:[]};
  },data);
  assert.equal(copy.result.digest,hash(Buffer.from(data,'base64')));
  assert.equal(copy.result.credential.status,'missing');
  assert.equal(copy.result.failed.length,0);
  records['eagle-copy.jpg']=copy;
  console.log('JPEG copy',copy.decision);
  for (const name of media) {
    const {thumbnail, result, decision, thumbnails, policy} = await page.evaluate(async name => {
      const {analyze, decide, ruleVersion} = await import('./app.js');
      const blob = await (await fetch('./examples/'+name)).blob();
      const file = new File([blob],name,{type:blob.type});
      const controller = new AbortController();
      let thumbnails = [];
      const result = await analyze(file,{
        signal:controller.signal, mode:'standard', update(){}, preview:values => { thumbnails=values; }
      });
      const poster = result.kind==='image' ? blob : await (await fetch('./examples/leopard.jpg')).blob();
      const image = await createImageBitmap(poster);
      const canvas = document.createElement('canvas');
      canvas.width=168;
      canvas.height=Math.round(168*image.height/image.width);
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      image.close();
      const thumbnail=canvas.toDataURL('image/jpeg',.89).split(',')[1];
      return {thumbnail,result,decision:decide(result).kind,thumbnails,policy:ruleVersion};
    }, name);
    assert.equal(hash(await readFile(new URL(name,destination))),result.digest);
    const frames = result.kind==='video' ? result.frames : [result];
    assert.ok(frames.every(f=>!f.failed.length));
    assert.ok(!['invalid','unavailable'].includes(result.credential.status));
    assert.equal(thumbnails.length,result.kind==='video'?frames.length:0);
    records[name]={result,decision,thumbnails,policy};
    await writeFile(new URL(name+'.thumb.jpg',destination),Buffer.from(thumbnail,'base64'));
    console.log(name,decision,result.credential.status);
  }
  const report = {pipeline, browser:browser.version(), records};
  await writeFile(new URL('reports.json',destination), JSON.stringify(report,null,2)+'\n');
});
