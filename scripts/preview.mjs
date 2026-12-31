// Render the project link preview with the app's wordmark, lens and sample.
// Unused in production. Requires an existing local build.
import { browserTest } from '../tests/support.mjs';
import { writeFile } from 'node:fs/promises';

await browserTest(async ({browser,url})=>{
  const page=await browser.newPage({viewport:{width:1200,height:630},colorScheme:'light',reducedMotion:'reduce'});
  await page.goto(url);
  await page.addStyleTag({content:`
    html{scrollbar-gutter:auto}
    body{display:block;height:630px}
    body::before{content:'';position:absolute;background:var(--accent);top:0;bottom:0;width:12px}
    .wrap{margin:0;width:100%;padding:0}
    .top{border:0;height:auto;min-height:0;position:absolute;top:66px;left:60px;width:auto}
    nav,.pick,.support,.privacy,.quick-choice,.behind,.foot,#guide,#examples,.tools,#stageHint,.skip,.viewer~*{display:none!important}
    .wordmark{font-size:33px;gap:10px;letter-spacing:-1.7px}
    .wordmark svg{width:49px;height:49px}
    #workbench{position:relative;display:block;padding:0;margin:0}
    #viewer{position:absolute;top:0;right:0;width:640px;height:630px}
    #stage{height:100%;aspect-ratio:auto;border-radius:0}
    #picture{object-fit:cover;object-position:19% 50%}
    #intro{position:absolute;top:207px;left:62px}
    #intro h1{font-size:74px;line-height:1.05}
    #intro .lead{font-size:26px;line-height:1.32;max-width:450px;letter-spacing:-.03em}
    #intro::after{content:'jayantkjais.github.io/frameassay';position:absolute;top:331px;left:0;font-weight:570;color:var(--primary);font-size:21px}
    #lens{width:184px}
    #stage[data-media=sample] #cross.origin{width:26px;height:26px}
  `});
  await page.evaluate(async()=>{
    document.querySelector('.lead').textContent='Check photos and video frames for signs of AI, on your device.';
    await document.fonts.ready;
    const photo=document.querySelector('#picture');
    await photo.decode();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const w=photo.naturalWidth*630/photo.naturalHeight;
    const x=w*.284-(w-640)*.19;
    const y=630*.321;
    const target={x:461,y:151};
    for (const [id,px,py] of [['cross',x,y],['lens',target.x,target.y],['lensLine',x,y]]) {
      const el=document.getElementById(id);
      el.style.left=px+'px';
      el.style.top=py+'px';
    }
    const line=document.getElementById('lensLine');
    line.style.width=Math.hypot(target.x-x,target.y-y)+'px';
    line.style.transform='rotate('+Math.atan2(target.y-y,target.x-x)+'rad)';
  });
  await writeFile('public/preview.jpg',await page.screenshot({type:'jpeg',quality:94}));
});
