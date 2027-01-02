// Test the visible area inside the viewer as well as the page. A clipped
// control can disappear inside a card without increasing the document width.
import assert from 'node:assert/strict';
import { browserTest } from './support.mjs';

await browserTest(async ({ browser, url }) => {
  const screen = await browser.newPage({ reducedMotion: 'reduce' });
  await screen.goto(url);
  await screen.waitForSelector('#strip img');
  await screen.evaluate(() => document.fonts.ready);

  const widths = [320, 375, 390, 620, 621, 768, 850, 851, 900, 975, 976, 1024, 1440];
  for (const width of widths) {
    await screen.setViewportSize({ width, height: width < 400 ? 568 : 820 });
    for (const size of [16, 24]) {
      const result = await screen.evaluate(px => {
        const root = document.documentElement;
        root.style.fontSize = px + 'px';
        const viewer = document.getElementById('viewer').getBoundingClientRect();
        const issues = [];
        if (root.scrollWidth > root.clientWidth + 1) issues.push('page overflow');
        for (const button of document.querySelectorAll('#strip button, #run, #expand, #zoom')) {
          const box = button.getBoundingClientRect();
          if (!box.width || !box.height || box.left < viewer.left - 1 ||
              box.right > viewer.right + 1 || box.bottom > viewer.bottom + 1 ||
              box.top < viewer.top - 1) {
            issues.push(button.id || button.getAttribute('aria-label'));
          }
        }
        return issues;
      }, size);
      assert.deepEqual(result, [], 'Layout at ' + width + 'px with ' + size + 'px text');
    }
  }
  await screen.evaluate(() => document.documentElement.style.fontSize = '');
  await screen.locator('#run').click();
  await screen.locator('#outcome').waitFor();
  await screen.locator('.outcome [data-reset]').click();
  await screen.locator('#run').waitFor();
  await screen.close();
  console.log('Sample gallery and controls passed at 13 widths and two text sizes.');
});

await browserTest(async ({browser,url})=>{
  const page=await browser.newPage({
    viewport:{width:375,height:667},isMobile:true,hasTouch:true,reducedMotion:'reduce'
  });
  await page.goto(url);
  if(!await page.locator('#methods').evaluate(m=>m.open)) await page.click('#methods summary');
  await page.tap('#extended');
  assert.match(await page.innerText('#modeHint'),/12 video frames/);
  await page.locator('#extended').press('ArrowRight');
  assert(await page.isChecked('#onlySigned'));
  assert.match(await page.innerText('#modeHint'),/Skips pixel/);
  await page.tap('#standard');
  await page.goto(url+'?example=leopard');
  await page.waitForSelector('#nextSignal');
  const selected=()=>page.locator('[data-frame][aria-pressed=true]').getAttribute('data-frame');
  const initial=await selected();
  await page.tap('#nextSignal');
  assert.notEqual(await selected(),initial);
  assert(await page.locator('[data-hit][aria-pressed=true]').count());
  const gap=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    return box('#viewer').top-box('.outcome').bottom;
  });
  assert(Math.abs(gap)<2,'The phone viewer should follow the summary without a desktop sticky offset');
  await page.close();
});
