// Build the link preview from the same wordmark, sample and magnifier as the app.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { browserTest } from '../tests/support.mjs';

await browserTest(async ({ browser, url }) => {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  await page.goto(url);
  await page.waitForSelector('#lens:not([hidden])');
  await page.evaluate(() => {
    const copy = document.createElement('div');
    copy.className = 'caption';
    copy.append(document.querySelector('.wordmark'));
    const heading = document.createElement('h1');
    heading.textContent = 'Check photos and videos for signs of AI.';
    const line = document.createElement('p');
    line.textContent = 'Check metadata, texture and motion on your device. No separate model download in Quick.';
    copy.append(heading, line);
    const frame = document.createElement('div');
    frame.className = 'photo';
    frame.append(document.getElementById('stage'));
    document.body.replaceChildren(copy, frame);
  });
  await page.addStyleTag({ content: `
    html { scrollbar-gutter:auto }
    body { display:grid; grid-template-columns: 545px 655px; background:#161b20; color:#f7f9fb }
    .caption { padding:64px 0 0 58px }
    .wordmark { font-size:35px; gap:12px; --signal:#ffc346 }
    .wordmark svg { width:48px; height:48px }
    h1 { margin:83px 0 30px; max-width:456px; font-size:67px; font-weight:590; line-height:1.04; letter-spacing:-.044em; text-wrap:pretty }
    p { max-width:403px; color:#cbd4de; font-size:24px; line-height:1.38; letter-spacing:-.01em }
    .photo { position:relative; overflow:hidden; height:630px }
    #stage { position:absolute; top:0; left:-53px; height:630px; width:945px; border-radius:0 }
    #stageHint,.tools { display:none }
    #lens { width:220px }
  ` });
  const fits = await page.evaluate(async () => {
    await document.fonts.ready;
    await document.getElementById('picture').decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const lens = document.getElementById('lens').getBoundingClientRect();
    const copy = document.querySelector('p').getBoundingClientRect();
    return lens.right < innerWidth && lens.top >= 0 && copy.bottom <= innerHeight - 48;
  });
  assert(fits, 'The preview clips the lens or caption');
  await writeFile('public/preview.jpg', await page.screenshot({ type:'jpeg', quality:94 }));
});
