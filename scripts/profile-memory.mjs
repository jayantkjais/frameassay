// Sample only renderer processes belonging to this temporary Chromium instance.
// RSS includes shared pages and browser overhead. It is not a device RAM limit.
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { browserTest } from '../tests/support.mjs';
import assert from 'node:assert/strict';

if (process.platform==='win32' || process.env.SITE_URL) throw Error('Run locally with ps on macOS or Linux.');
const repetitions=Number(process.argv[2]??1);
assert(Number.isSafeInteger(repetitions)&&repetitions>0);
process.env.WEB_RUNTIME='1';
for(let i=0;i<repetitions;i++) {
  for (const file of ['eagle.png','study.png','leopard.mp4']) {
    const modes=file==='eagle.png'?['lite']:file.endsWith('png')?['lite','standard','extended']:['lite','standard'];
    for (const mode of (i%2?modes.reverse():modes)) await browserTest(async ({url,browser})=>{
      const session=await browser.newBrowserCDPSession();
      const page=await browser.newPage({viewport:{width:375,height:667},isMobile:true,hasTouch:true});
      const weights=new Set();
      page.on('request',r=>{
        if(r.url().includes('.onnx')) weights.add(new URL(r.url()).pathname.split('/').pop());
      });
      await page.goto(url);
      await page.tap('#'+mode);
      assert(!await page.evaluate(()=>crossOriginIsolated));
      const {processInfo}=await session.send('SystemInfo.getProcessInfo');
      const ids=processInfo.filter(p=>p.type==='renderer').map(p=>p.id);
      assert(ids.length>0);
      const rss=()=>{
        const lines=execFileSync('ps',['-o','rss=','-p',ids.join(',')],{encoding:'utf8'});
        return Math.max(...lines.trim().split(/\s+/).map(Number))/1024;
      };
      const idle=rss();
      let peak=idle, samples=0, finished=false;
      const sample=async()=>{
        while(!finished) {
          peak=Math.max(peak,rss());
          samples++;
          await delay(150);
        }
      };
      const monitor=sample();
      try {
        await page.setInputFiles('#choose','public/examples/'+file);
        await page.waitForSelector('#outcome,#error:not([hidden])',{timeout:480000});
        assert(await page.isVisible('#outcome'),await page.innerText('#error'));
      } finally {
        finished=true;
        await monitor;
      }
      if(mode==='lite') assert.deepEqual([...weights],file==='eagle.png'?[]:['frontier.onnx']);
      console.log(JSON.stringify({file,mode,run:i+1,browser:browser.version(),samples,
        idleMiB:Math.round(idle),peakMiB:Math.round(peak),models:[...weights]}));
    });
  }
}
