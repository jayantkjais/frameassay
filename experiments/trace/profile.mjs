// Renderer RSS in desktop Chrome. Deliberately excludes GPU and browser processes.
import { browserTest } from '../../tests/support.mjs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
process.env.WEB_RUNTIME = '1';
const files = process.argv.slice(2);
assert(files.length && !process.env.SITE_URL);
for (const path of files) await browserTest(async ({url,browser}) => {
  const page = await browser.newPage({viewport:{width:375,height:667},isMobile:true,hasTouch:true});
  const session = await browser.newBrowserCDPSession();
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  await page.goto(url+'compact.html');
  page.on('request',r => { if (!r.url().startsWith('blob:') && r.url()!==url+'mark.svg') errors.push(r.url()); });
  const {processInfo} = await session.send('SystemInfo.getProcessInfo');
  const ids = processInfo.filter(p => p.type==='renderer').map(p => p.id);
  assert(ids.length);
  const rss = () => {
    const kb = execFileSync('ps',['-o','rss=','-p',ids.join(',')],{encoding:'utf8'});
    return Math.max(...kb.trim().split(/\s+/).map(Number))*1024;
  };
  const idle = rss();
  let peak = idle, samples = 0;
  const timer = setInterval(() => {peak = Math.max(peak,rss()); samples++}, 30);
  try {
    const picker = page.waitForEvent('filechooser');
    await page.tap('#pick');
    await (await picker).setFiles(path);
    await page.waitForFunction(() => document.querySelector('#clear').textContent==='Clear' &&
      !document.querySelector('#clear').hidden, null, {timeout:70000});
    const result = await page.innerText('#message');
    assert.match(result,/^(Inconclusive|Texture flag)/);
    await wait(250);
    await page.tap('#clear');
    assert.equal(await page.innerText('#message'),'');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({file:path.split('/').pop(),idle,peak,samples,browser:browser.version()}));
  } finally { clearInterval(timer); }
});
