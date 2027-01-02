import { browserTest } from './support.mjs';
import assert from 'node:assert/strict';

await browserTest(async ({url,browser}) => {
  for (const width of [320,390,1280]) {
    const mobile = width < 500;
    const page = await browser.newPage({viewport:{width,height:mobile?568:780},
      isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      const path = r.url();
      if ((!path.startsWith(url) && !path.startsWith('blob:')) || /\.onnx|\.wasm/.test(path)) errors.push(path);
    });
    await page.goto(url+'compact.html');
    await page.waitForLoadState('networkidle');
    const choose = page.locator('#pick'), clear = page.locator('#clear');
    const read = async file => {
      const picker = page.waitForEvent('filechooser');
      if (mobile) await choose.tap(); else await choose.press('Enter');
      await (await picker).setFiles(file);
      await page.waitForFunction(()=>document.querySelector('#clear').textContent==='Clear' &&
        !document.querySelector('#clear').hidden);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      return page.innerText('#message');
    };
    assert.match(await read({name:'empty.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(0)}),/empty/);
    for (const name of ['study.png','leopard.mp4']) {
      assert.match(await read('public/examples/'+name),/^(Inconclusive|Texture flag)/);
      await clear.click();
      assert.equal(await page.innerText('#message'),'');
    }
    const tiny = await page.evaluate(async()=>{
      const canvas = new OffscreenCanvas(72,72);
      canvas.getContext('2d').fillRect(0,0,72,72);
      const bytes = await (await canvas.convertToBlob()).arrayBuffer();
      return Array.from(new Uint8Array(bytes));
    });
    assert.match(await read({name:'tiny.png',mimeType:'image/png',buffer:Buffer.from(tiny)}),/144 pixels/);
    await page.evaluate(async()=>{
      const input = document.querySelector('#media');
      const data = new DataTransfer();
      data.items.add(new File(['invalid'],'cancel.jpg'));
      input.files = data.files;
      input.dispatchEvent(new Event('change'));
      document.querySelector('#clear').click();
    });
    assert.equal(await page.innerText('#message'),'');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Compact checks passed at',width);
  }
});
