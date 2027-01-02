import {browserTest} from './support.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

await browserTest(async ({browser,url})=>{
  for(const width of [320,390,1366]){
    const phone=width<600;
    const page=await browser.newPage({viewport:{width,height:phone?642:820},
      hasTouch:phone,isMobile:phone,colorScheme:width===390?'dark':'light',reducedMotion:'reduce'});
    const requests=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) requests.push(r.url())});
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    assert(await page.isChecked('#quick'));
    assert(!requests.some(s=>/\.onnx|\.wasm|\/weights\//.test(s)));
    const check=async name=>{
      const n=requests.length;
      await page.setInputFiles('#choose',resolve('public/examples',name));
      await page.waitForSelector('#saveQuick');
      assert.deepEqual(requests.slice(n),[]);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.match(await page.innerText('.quick-note'),/SynthID was not tested/);
    };
    await check('eagle.png');
    assert.equal(await page.innerText('#outcome'),'AI generation declared');
    assert.equal(await page.locator('#sampling canvas').count(),3);
    await page.click('#verifyRecord');
    await page.waitForFunction(()=>document.querySelector('#outcome')?.textContent==='Signed as AI-generated');
    assert.match(await page.innerText('.evidence'),/Google/);
    assert(!requests.some(s=>s.includes('.onnx')));
    const saved=page.waitForEvent('download');
    await page.click('#saveQuick');
    const summary=await readFile(await (await saved).path(),'utf8');
    assert.match(summary,/Signed as AI-generated/);
    assert(!summary.includes('eagle.png'));
    await page.click('[data-reset]');
    await page.waitForLoadState('networkidle');
    await check('leopard.mp4');
    assert.equal(await page.locator('#sampling button').count(),4);
    await page.locator('#sampling button').last().click();
    assert(await page.evaluate(()=>document.querySelector('#player').currentTime>0));
    await page.click('[data-reset]');
    await page.click('[data-info=method]');
    assert.match(await page.innerText('#article'),/SynthID/);
    await page.keyboard.press('Escape');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Quick metadata, visual evidence, verification, download, privacy and clip navigation passed at',width);
  }
});
