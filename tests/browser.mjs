// End-to-end checks run the production WASM and real model files on localhost.
// Set EXTENDED=1 for the slower third-model and twelve-frame exercises.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { browserTest } from './support.mjs';

const examples = fileURLToPath(new URL('../public/examples/',import.meta.url));
const layout = async (p,name) => {
  const overflow = await p.evaluate(()=> {
    const root=document.documentElement;
    const sheet=document.querySelector('dialog[open]');
    return Math.max(root.scrollWidth-root.clientWidth, sheet ? sheet.scrollWidth-sheet.clientWidth : 0);
  });
  assert(overflow<=1,name+' overflowed by '+overflow);
};

async function saved(p,format) {
  await p.click('#export');
  const [download] = await Promise.all([
    p.waitForEvent('download'),p.click('[data-save="'+format+'"]')
  ]);
  assert(download.suggestedFilename().endsWith('.'+format));
  const text=await readFile(await download.path(),'utf8');
  assert(!text.includes('secret-file-name'));
  assert(!text.includes('data:image/'));
  return format==='json' ? JSON.parse(text) : text;
}

await browserTest(async({browser,url})=>{
  const unexpected = [];
  const errors = [];
  async function open(width,height) {
    const phone=width<=620;
    const p=await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,
      reducedMotion:'reduce',colorScheme:phone?'dark':'light',acceptDownloads:true});
    p.setDefaultTimeout(15000);
    p.on('pageerror',e=>errors.push(e.message));
    p.context().on('request',r=>{
      const allowed = r.url().startsWith(url) || /^(blob|data):/.test(r.url());
      if (!allowed || !['GET','HEAD'].includes(r.method())) unexpected.push([r.method(),r.url()]);
    });
    await p.goto(url);
    await p.evaluate(()=>document.fonts.ready);
    await layout(p,'Home '+width);
    return p;
  }
  const ready = async p=>{
    await p.locator('#outcome,#error:not([hidden])').first().waitFor({timeout:180000});
    if(await p.locator('#error').isVisible())throw new Error(await p.locator('#error').textContent());
    await layout(p,'Result');
  };
  const rerun = async (p,button)=>{
    const prior=await p.locator('#outcome').elementHandle();
    await p.click(button);
    await p.waitForFunction(el=>!el.isConnected, prior);
    await prior.dispose();
    await ready(p);
  };
  for (const [width,height] of [[320,568],[390,844],[768,1024],[1024,720],[1440,900]]) {
    const p=await open(width,height);
    await p.locator('button[data-info="results"]:visible').first().click();
    await p.waitForSelector('#article table');
    await layout(p,'Evaluation '+width);
    await p.keyboard.press('Escape');
    await p.click('#theme');
    const dark = await p.locator('html').getAttribute('data-theme');
    assert.equal(dark,width<=620?'light':'dark');
    if(await p.getAttribute('#zoom','aria-pressed')==='true') await p.click('#zoom');
    await p.click('#zoom');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.locator('#zoom').getAttribute('aria-pressed'),'true');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#zoom').getAttribute('aria-pressed'),'false');
    await p.locator('#expand').press('Enter');
    await p.waitForSelector('#full[open]');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#viewer .gallery-head + #stage + #examples');
    assert.equal(await p.evaluate(()=>document.activeElement?.id),'expand');
    await p.locator('[data-example="0"]').press('ArrowLeft');
    await p.waitForFunction(()=>document.querySelector('#sample-kind').textContent.includes('×'));
    assert.equal(await p.innerText('#sampleName'),'River eagle');
    assert.match(await p.innerText('#sample-kind'),/1024 × 1024\s+·\s+PNG/);
    await p.keyboard.press('Home');
    assert.equal(await p.innerText('#sampleName'),'Red fox');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.innerText('#sampleName'),'Reading room');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(()=>document.querySelector('#player').videoWidth > 0);
    assert.match(await p.innerText('#sample-kind'),/\d+ × \d+\s+·\s+MP4/);
    await p.keyboard.press('End');
    assert.equal(await p.evaluate(()=>document.activeElement?.dataset.example),'4');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.innerText('#sampleName'),'Red fox');
    if (width===320) {
      await p.tap('[data-example="4"]');
      await p.tap('#run');
      await ready(p);
      assert.equal(await p.innerText('#outcome'),'Signed as AI-generated');
      assert.match(await p.innerText('#analysis'),/Google LLC/);
      await p.tap('#export');
      await layout(p,'Save dialog');
      await p.keyboard.press('Escape');
    }
    await p.close();
  }
  console.log('Layouts, keyboard, touch, themes and signed Google sample passed');
  const p=await open(1310,880);
  if(!await p.locator('#methods').evaluate(m=>m.open)) await p.click('#methods summary');
  await p.check('#standard');
  const input=p.locator('#choose');
  await input.setInputFiles({name:'broken.mp4',mimeType:'video/mp4',buffer:Buffer.from('invalid contents')});
  await p.waitForSelector('#error:not([hidden])');
  await p.click('#dismiss');
  await p.click('#run');
  await ready(p);
  await p.click('#rerun');
  await p.click('#cancel');
  await p.waitForSelector('#rerun');
  await p.click('[data-reset]');
  await p.waitForSelector('#intro:not([hidden])');
  const file=await readFile(examples+'study.png');
  await input.setInputFiles({name:'secret-file-name.png',mimeType:'image/png',buffer:file});
  await ready(p);
  const report=await saved(p,'json');
  assert.equal(report.source,'on-device');
  assert.equal(report.report.measurements.length,2);
  assert.equal(report.report.views.length,2);
  assert.equal(report.report.failed.length,0);
  assert.equal(report.remoteLookups,false);
  assert.equal(report.decision.title,await p.innerText('#outcome'));
  const html=await saved(p,'html');
  assert(!/<script|<img|<iframe|<audio|<video/i.test(html));
  assert(html.includes(report.report.digest));
  assert(html.includes(report.decision.title));
  const paper=await browser.newPage();
  await paper.setViewportSize({width:320,height:660});
  await paper.setContent(html);
  await layout(paper,'Printed report');
  await paper.close();
  await p.click('#region summary');
  await p.locator('#x').press('ArrowLeft');
  await p.click('[data-view="1"]');
  await p.waitForSelector('#region:not([open])',{state:'attached'});
  assert.equal(await p.locator('#x').inputValue(),'49');
  await p.waitForSelector('#focusArea');
  await p.click('#region summary');
  await rerun(p,'#checkRegion');
  const crop=await saved(p,'json');
  assert(crop.report.region?.width>=256);
  assert.equal(crop.report.digest,report.report.digest);
  assert(!crop.decision.kind.startsWith('signed-'));
  await p.getByText('Back to full photo').click();
  if (process.env.EXTENDED==='1') {
    await rerun(p,'#extend');
    const more=await saved(p,'json');
    assert.equal(more.report.measurements.length,3);
    assert.equal(more.report.mode,'extended');
    assert.equal(more.report.failed.length,0);
  }
  console.log('Input validation, cancel, still analysis, exported reports and region checks passed');
  await p.click('[data-reset]');
  await p.click('[data-example="2"]');
  await p.click('#run');
  await ready(p);
  const recorded=await saved(p,'json');
  assert.equal(recorded.source,'recorded-example');
  await rerun(p,'#rerun');
  const clip=await saved(p,'json');
  assert.equal(clip.source,'on-device');
  assert.equal(recorded.report.digest,clip.report.digest);
  assert.equal(clip.kind,'video');
  assert(clip.report.frames.length>=3 && clip.report.frames.length<=6);
  assert.equal(clip.report.frames.length,await p.locator('[data-frame]').count());
  assert(clip.report.frames.every(frame=>frame.failed.length===0));
  assert((await saved(p,'html')).includes('Frame 1'));
  const i=2;
  await p.click('[data-frame="'+i+'"]');
  await p.waitForFunction(t=>{
    const v=document.getElementById('player');
    return !v.seeking && Math.abs(v.currentTime-t)<0.02;
  },clip.report.frames[i].time);
  await rerun(p,'#still');
  const still=await saved(p,'json');
  assert.equal(still.kind,'image');
  assert.equal(still.extractedFrom.videoSha256,clip.report.digest);
  assert(!still.decision.kind.startsWith('signed-'));
  await p.getByText('Back to video').click();
  assert.equal(await p.locator('[data-frame][aria-pressed="true"]').getAttribute('data-frame'),String(i));
  if(process.env.EXTENDED==='1'){
    await rerun(p,'#extend');
    const more=await saved(p,'json');
    assert.equal(more.report.mode,'extended');
    assert(more.report.frames.length>=clip.report.frames.length && more.report.frames.length<=12);
  }
  await p.click('[data-reset]');
  await input.setInputFiles(examples+'fox.jpg');
  await p.waitForSelector('#pending');
  await input.setInputFiles(examples+'eagle.png');
  await ready(p);
  assert.equal(await p.innerText('#outcome'),'Signed as AI-generated');
  await p.click('[data-reset]');
  assert.equal(await p.locator('#outcome').count(),0);
  await p.close();
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
  console.log('Video timeline, still extraction, file replacement and local-only requests passed');
});
