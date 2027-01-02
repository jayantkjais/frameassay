// Run a fresh Lite check, including the real WASM runtime and local model.
// Compare exported readings with the same model in the full recorded run.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserTest } from './support.mjs';

const examples=JSON.parse(await readFile('public/examples/reports.json','utf8')).records;
await browserTest(async ({browser,url})=>{
  // A verified declaration of AI use needs no pixel confirmation in Lite.
  const signed=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
  const downloads=[];
  signed.on('request',r=>{if(/\.onnx|ort-wasm/.test(r.url())) downloads.push(r.url())});
  await signed.goto(url);
  if(!await signed.locator('#methods').evaluate(m=>m.open)) await signed.click('#methods summary');
  await signed.tap('#lite');
  await signed.setInputFiles('#choose','public/examples/eagle.png');
  await signed.waitForSelector('#saveHistory',{timeout:90000});
  assert.match(await signed.innerText('#outcome'),/Signed as AI-generated/);
  assert.deepEqual(downloads,[]);
  assert(await signed.isVisible('#fullCheck'));
  await signed.close();
  console.log('Verified AI record in Lite without downloading pixel models');
  for (const name of ['study.png','leopard.mp4']) {
    const p=await browser.newPage({
      viewport:{width:375,height:667},isMobile:true,hasTouch:true,reducedMotion:'reduce'
    });
    p.setDefaultTimeout(90000);
    const weights=[];
    const offsite=[];
    p.on('request',r=>{
      if(r.url().includes('.onnx')) weights.push(new URL(r.url()).pathname.split('/').pop());
      if(r.url().startsWith('http')&&!r.url().startsWith(url)) offsite.push(r.url());
    });
    await p.goto(url);
    if(!await p.locator('#methods').evaluate(m=>m.open)) await p.click('#methods summary');
    await p.tap('#lite');
    assert.match(await p.innerText('#modeHint'),/One model/);
    await p.setInputFiles('#choose','public/examples/'+name);
    await p.waitForSelector('#outcome',{timeout:200000});
    await p.tap('#export');
    const [file]=await Promise.all([p.waitForEvent('download'),p.tap('[data-save="json"]')]);
    const saved=JSON.parse(await readFile(await file.path(),'utf8'));
    assert.equal(saved.report.mode,'lite');
    assert.equal(saved.source,'on-device');
    assert.equal(saved.remoteLookups,false);
    assert.deepEqual(saved.modelVersions.map(m=>m.id),['frontier']);
    assert.deepEqual(weights,['frontier.onnx']);
    assert.deepEqual(offsite,[]);
    assert.notEqual(saved.decision.kind,'strong');
    const check=(actual,reference)=>{
      assert.equal(actual.measurements.length,1);
      assert.deepEqual(actual.failed,[]);
      assert.equal(actual.views.length,reference.views.length);
      const readings=[actual.measurements[0],...actual.views];
      const full=[reference.measurements[0],...reference.views];
      for (const [i,item] of readings.entries()) {
        assert.equal(item.id,'frontier');
        for (const key of ['primary','resaved']) {
          // Browser codecs and different devices can change pixel values.
          if(process.env.EXACT_FIXTURES==='1') assert(Math.abs(item[key]-full[i][key])<0.001);
          assert(item[key]>=0 && item[key]<=1);
        }
      }
    };
    const expected=examples[name].result;
    if(saved.kind==='image') check(saved.report,expected);
    else {
      assert.equal(saved.report.frames.length,expected.frames.length);
      saved.report.frames.forEach((frame,i)=>check(frame,expected.frames[i]));
    }
    assert(await p.isVisible('#extend'));
    assert.match(await p.innerText('#extend'),/Standard/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    console.log(name,saved.decision.kind,weights.join(', '));
    await p.close();
  }
});
