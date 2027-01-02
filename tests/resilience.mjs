// Serve only the local build inside an isolated browser context. HTTPS makes
// Cache Storage and the same code paths as a cold visit available offline.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserTest } from './support.mjs';

const base='https://frameassay.test/frameassay/';
const dir=resolve(process.env.PORTABLE_APP || '.', 'dist');
const names={'js':'text/javascript','mjs':'text/javascript','css':'text/css','woff2':'font/woff2',
  'html':'text/html','json':'application/json','svg':'image/svg+xml','jpg':'image/jpeg',
  'png':'image/png','wasm':'application/wasm','mp4':'video/mp4'};
await browserTest(async ({browser})=>{
  const p=await browser.newPage({viewport:{width:1040,height:800},reducedMotion:'reduce'});
  const errors=[],external=[],network=new Map();
  let rejectSecond=true;
  p.setDefaultTimeout(120000);
  p.on('pageerror',error=>errors.push(error.message));
  await p.context().route('**/*',async route=>{
    const req=route.request(), url=req.url();
    if (!url.startsWith(base) || req.method()!=='GET') {
      external.push(url);
      return route.abort();
    }
    const path=new URL(url).pathname.slice('/frameassay/'.length)||'index.html';
    if (path.includes('..') || !/^[a-z0-9_./-]+$/i.test(path)) return route.abort();
    const count=(network.get(path)??0)+1;
    network.set(path,count);
    if(path==='weights/frontier.onnx' && count===1) return route.fulfill({status:200,body:'cut short'});
    if(path==='weights/pe_small.onnx' && rejectSecond) return route.fulfill({status:503,body:'not available'});
    await route.fulfill({status:200,path:resolve(dir,path),contentType:names[path.split('.').pop()]??'application/octet-stream'});
  });
  const retry=async()=>{
    const previous=await p.locator('#outcome').elementHandle();
    await p.click('#rerun');
    await p.waitForFunction(element=>!element.isConnected,previous);
    await previous.dispose();
    await waitForReport();
  };
  await p.goto(base+'?example=study');
  const waitForReport=async()=>{await p.waitForSelector('#outcome');};
  await waitForReport();
  assert.equal(await p.evaluate(()=>crossOriginIsolated),false);
  assert.match(await p.innerText('#analysis'),/Recorded example/);
  assert.equal([...network.keys()].some(k=>k.includes('weights/')),false);
  await retry();
  assert.equal(await p.innerText('#outcome'),'Pixel check incomplete');
  assert.equal(network.get('weights/frontier.onnx'),2);
  assert.equal(network.get('weights/pe_small.onnx'),2);
  rejectSecond=false;
  await retry();
  assert.equal(await p.innerText('#outcome'),'Strong AI signal');
  assert.equal(network.get('weights/frontier.onnx'),2);
  assert.equal(network.get('weights/pe_small.onnx'),3);
  const cached=await p.evaluate(async()=>{
    const c=await caches.open('frameassay.models.v1');
    const names=(await c.keys()).map(req=>req.url);
    const url=names.find(name=>name.includes('/frontier.onnx'));
    const size=(await (await c.match(url)).arrayBuffer()).byteLength;
    await c.put(url,new Response(new Uint8Array(size)));
    return names;
  });
  assert.equal(cached.length,2);
  assert(cached.every(name=>name.startsWith(base+'weights/')));
  const image=await readFile(resolve(dir,'examples/study.png'));
  await p.evaluate(()=>document.querySelector('#standard').click());
  await p.locator('#choose').setInputFiles({name:'never-store-this.png',mimeType:'image/png',buffer:image});
  await p.waitForFunction(()=>document.querySelector('#fileInfo')?.innerText.includes('never-store-this'));
  await waitForReport();
  assert.equal(await p.innerText('#outcome'),'Strong AI signal');
  assert.equal(network.get('weights/frontier.onnx'),3);
  assert.equal(network.get('weights/pe_small.onnx'),3);
  await p.click('[data-reset]');
  await p.locator('button[data-info=privacy]').first().click();
  await p.click('#clearModels');
  await p.waitForFunction(()=>document.getElementById('cacheStatus').textContent.includes('cleared'));
  assert.deepEqual(await p.evaluate(()=>caches.keys()),[]);
  assert(![...network.keys()].some(s=>s.includes('never-store-this')));
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  console.log('Truncated download, offline fallback, retry, integrity validation, cache reuse and removal passed');
  await p.close();
});
