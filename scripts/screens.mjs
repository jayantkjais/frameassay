// Capture the deployed layout using only bytes from the local static build.
import {browserTest} from '../tests/support.mjs';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const output=process.argv[2]??'docs';
const base='https://frameassay.test/frameassay/';
await browserTest(async ({url,browser})=>{
  const errors=[];
  const shoot=async(page,name)=>{
    await page.mouse.move(0,0);
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('#picture:not([hidden]),#strip img,#timeline img')].map(img=>img.decode()));
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    });
    // The browser reserves space for its scrollbar but the captured page
    // excludes it. Keep the artwork inside the actual content viewport.
    const clip = await page.evaluate(() => ({
      x: 0, y: 0, width: document.documentElement.clientWidth, height: innerHeight
    }));
    const jpg=await page.screenshot({type:'jpeg',clip,quality:93,animations:'disabled'});
    await writeFile(resolve(output,name+'.jpg'),jpg);
    console.log(name,jpg.byteLength,createHash('sha256').update(jpg).digest('hex').slice(0,12));
  };
  for(const width of [1440,390]){
    const phone=width<600;
    const p=await browser.newPage({viewport:{width,height:phone?856:932},deviceScaleFactor:phone?2:1.5,
      hasTouch:phone,isMobile:phone,colorScheme:phone?'dark':'light',reducedMotion:'reduce'});
    p.on('pageerror',err=>errors.push(err.message));
    await p.context().route('**/*',async route=>{
      const req=route.request().url();
      if(!req.startsWith(base)) return route.abort();
      const response=await route.fetch({url:url+req.slice(base.length)});
      await route.fulfill({response});
      await response.dispose();
    });
    await p.goto(base);
    // Show the complete picker and sample action, including longer download labels.
    const homeHeight=await p.locator('#workbench').evaluate(el=>Math.ceil(el.getBoundingClientRect().bottom));
    await p.setViewportSize({width,height:homeHeight+(phone ? 0 : 50)});
    await shoot(p,phone?'phone-preview':'web-preview');
    if (!phone) {
      await p.setInputFiles('#choose','public/examples/eagle.png');
      await p.waitForSelector('#saveQuick');
      const bottom=await p.locator('#workbench').evaluate(el=>Math.ceil(el.getBoundingClientRect().bottom));
      await p.setViewportSize({width,height:bottom+20});
      await shoot(p,'quick-report');
    }
    await p.setViewportSize({width,height:phone?856:932});
    await p.goto(base+'?example=leopard');
    await p.waitForSelector('#outcome');
    await p.waitForFunction(()=>{const el=document.querySelector('video');return el.readyState>=2&&!el.seeking&&el.currentTime>0;});
    await p.evaluate(()=>new Promise(resolve=>{
      const v=document.querySelector('video');
      if(v.getVideoPlaybackQuality().totalVideoFrames>0) resolve(); else v.requestVideoFrameCallback(resolve);
    }));
    // Chromium keeps the native progress indicator briefly after a seek
    // even when the paused frame has already reached the compositor.
    await p.waitForFunction(()=>document.querySelector('video').readyState >= 3);
    await p.waitForTimeout(1100);
    const end = await p.locator(phone ? '#timeline' : '#analysis').evaluate(el =>
      Math.ceil(el.getBoundingClientRect().bottom));
    await p.setViewportSize({width, height: end + (phone ? 18 : 44)});
    await shoot(p,phone?'mobile-report':'video-review');
    if (phone) await p.setViewportSize({width, height:856});
    await p.goto(base+'?example=eagle&compare=jpeg');
    await p.waitForSelector('#delta');
    if(!phone){
      await p.setViewportSize({width:1276,height:834});
      await p.locator('#split').press('ArrowLeft');
      await p.locator('#split').blur();
      await shoot(p,'comparison');
    } else {
      await p.tap('#pairDismiss');
      await p.waitForSelector('#outcome');
      await shoot(p,'phone-credential');
    }
    await p.close();
  }
  assert.deepEqual(errors,[]);
});
