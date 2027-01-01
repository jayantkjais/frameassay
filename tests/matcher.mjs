import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserTest } from './support.mjs';

const example=name=>new URL('../public/examples/'+name,import.meta.url);
const jsonFile=data=>({name:'read this <img>.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});

await browserTest(async({url,browser})=>{
  const p=await browser.newPage({viewport:{width:390,height:704},hasTouch:true,isMobile:true,acceptDownloads:true});
  p.setDefaultTimeout(30000);
  const errors=[], outgoing=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    if (!/^(data:|blob:)/.test(r.url())) outgoing.push([r.method(),r.url()]);
  });
  await p.goto(url+'?example=eagle&compare=jpeg');
  await p.waitForSelector('#savePair:enabled');
  await p.tap('#savePair');
  const [download]=await Promise.all([
    p.waitForEvent('download'), p.tap('[data-pair-save="json"]')
  ]);
  const data=JSON.parse(await readFile(await download.path(),'utf8'));
  await p.goto(url+'?match=report');
  await p.waitForSelector('#match[open]');
  const report=p.locator('#pick-report'),media=p.locator('#pick-media');
  const result=p.locator('#matchResult');
  const found=async text=>{
    await p.waitForFunction(t=>document.querySelector('#matchResult').textContent.includes(t),text);
  };
  const frame=async name=>({name:'private #1 '+name,mimeType:name.endsWith('.jpg')?'image/jpeg':'image/png',buffer:await readFile(example(name))});
  // The report is user-supplied. It is only a source of fingerprints.
  data.A.inspection.decision.title='Never display this message';
  data.A.inspection.modelVersions=[{url:'https://example.invalid/anything'}];
  await report.setInputFiles(jsonFile(data));
  await media.setInputFiles(await frame('eagle-copy.jpg'));
  await found('Photo B');
  await p.locator('#matchDetails summary').press('Enter');
  assert.equal(await p.locator('#matchPrints dd').count(),3);
  assert.equal(await p.locator('#matchPrints dd').last().innerText(),data.B.inspection.report.digest);
  assert(!await p.isVisible('#match img'));
  assert(!(await p.innerText('#match')).includes('Never display'));
  await media.setInputFiles(await frame('eagle.png'));
  await found('Photo A');
  const changed=await frame('eagle.png');
  changed.buffer[changed.buffer.length-1]^=1;
  await media.setInputFiles(changed);
  await found('Different fingerprints');
  await report.setInputFiles(jsonFile({schema:'frameassay/v5'}));
  await p.waitForFunction(()=>document.getElementById('file-report').textContent.includes('Choose a FrameAssay'));
  assert.equal(await result.textContent(),'');
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>!document.querySelector('#match[open]')&&!document.querySelector('#matchPrints dd'));
  // A two-file drop should never start analysis or load any model weights.
  const single=data.B.inspection;
  await p.evaluate(async input=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([await (await fetch('./examples/eagle-copy.jpg')).blob()],'media.jpeg',{type:'image/jpeg'}));
    transfer.items.add(new File([JSON.stringify(input)],'saved.JSON'));
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,cancelable:true}));
  },single);
  await found('Fingerprint matches');
  await p.tap('#matchDismiss');
  await p.waitForFunction(()=>!document.querySelector('#match[open]')&&!document.querySelector('#matchPrints dd'));
  await p.locator('[data-match]:visible').first().tap();
  assert.equal(await result.textContent(),'');
  assert.deepEqual(errors,[]);
  for (const [method,link] of outgoing) {
    assert.equal(method,'GET');
    assert(link.startsWith(url));
    assert(!link.includes('/weights/') && !link.includes('/runtime/'));
    assert(!link.includes('private') && !link.includes('saved.JSON') && !link.includes(single.report.digest));
  }
  await p.close();
  console.log('Local report matching, changed bytes, saved comparisons, two-file drop, focus, privacy and reset passed');
});
