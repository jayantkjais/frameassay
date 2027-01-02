// Run with a manifest, media directory and fresh output file. Input media
// stays local. The browser sees anonymous bytes without ground-truth labels.
import {browserTest} from '../../tests/support.mjs';
import {readFile,appendFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [manifest,dir,out]=process.argv.slice(2);
const rows=JSON.parse(await readFile(manifest));
const hash=data=>createHash('sha256').update(data).digest('hex');
const module=await readFile(new URL('./features.mjs',import.meta.url));
const version=hash(module);
const done=new Set();
try {
  for(const line of (await readFile(out,'utf8')).trim().split('\n').filter(Boolean)){
    const row=JSON.parse(line);
    assert.equal(row.version,version);
    done.add(row.sha256);
  }
} catch(e){ if(e.code!=='ENOENT') throw e; }
const queue=rows.filter(r=>!done.has(r.sha256));
await browserTest(async({url,browser})=>{
  async function run(){
    const page=await browser.newPage();
    await page.route(url+'app.js',r=>r.fulfill({contentType:'application/javascript',body:module}));
    await page.goto(url);
    while(queue.length){
      const {name,sha256,path}=queue.shift();
      assert.match(name,/^[\w-]+\.(mp4|jpg|png|jpeg|webp)$/i);
      const source=path??resolve(dir,name);
      assert.equal(hash(await readFile(source)),sha256);
      await page.setInputFiles('#choose',source);
      const result=await page.evaluate(async video=>{
        const {sampleFrame,pool}=await import('./app.js');
        const el=document.querySelector('#choose'), file=el.files[0];
        el.value='';
        const frame=(image,w,h)=>sampleFrame(image,w,h).map(v=>+v.toPrecision(7));
        async function copy(image,w,h,quality){
          const canvas=new OffscreenCanvas(w,h);
          try {
            const ctx=canvas.getContext('2d',{alpha:false});
            ctx.imageSmoothingQuality='high';
            ctx.drawImage(image,0,0,w,h);
            const bitmap=await createImageBitmap(await canvas.convertToBlob({type:'image/jpeg',quality}));
            try {return frame(bitmap,w,h)} finally {bitmap.close()}
          } finally {canvas.width=canvas.height=0}
        }
        try {
          if(!video){
            const img=await createImageBitmap(file);
            try {
              const {width:w,height:h}=img;
              const scale=256/Math.min(w,h);
              return {raw:frame(img,w,h),jpeg:await copy(img,w,h,.88),
                scaled:await copy(img,Math.round(w*scale),Math.round(h*scale),.82)};
            } finally {img.close()}
          }
          const v=document.createElement('video');
          const address=URL.createObjectURL(file);
          v.muted=true;
          const ready=event=>new Promise((ok,fail)=>{
            const timer=setTimeout(()=>fail(Error('Timeout')),12000);
            v.addEventListener(event,()=>{clearTimeout(timer);ok()},{once:true});
            v.onerror=()=>{clearTimeout(timer);fail(Error('Video unavailable'))};
          });
          try{
            const loaded=ready('loadedmetadata');
            v.src=address;
            await loaded;
            const frames=[],scaled=[];
            const w=v.videoWidth,h=v.videoHeight,scale=256/Math.min(w,h);
            for(const t of [.12,.38,.62,.88]){
              const at=ready('seeked');
              v.currentTime=t*v.duration;
              await at;
              frames.push(frame(v,w,h));
              scaled.push(await copy(v,Math.round(w*scale),Math.round(h*scale),.82));
            }
            return {raw:pool(frames),scaled:pool(scaled)};
          } finally {v.removeAttribute('src');v.load();URL.revokeObjectURL(address)}
        } catch(e){ return {error:e.message}; }
      },name.endsWith('.mp4'));
      await appendFile(out,JSON.stringify({sha256,version,...result})+'\n');
      done.add(sha256);
      if(result.error) console.log('skip',name,result.error);
      if(done.size%100===0) console.log(done.size);
    }
    await page.close();
  }
  await Promise.all([run(),run(),run()]);
});
