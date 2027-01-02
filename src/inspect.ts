import type * as Ort from 'onnxruntime-web';
import models from '../models.lock.json';
import { verify } from './cred.ts';
import { identify, maxBytes, maxPixels, maxVideoBytes, sha256, container } from './files.ts';
import type { Credential, Format, ModelID, PixelReport, Rect, WorkerMessage, WorkerRequest, Frame, Mode } from './types.ts';
import { readModel } from './weights.ts';
import { cornerHint, limitations } from './visual.ts';

import { frameMode, modelIDs } from './policy.ts';

const post = (m: WorkerMessage) => self.postMessage(m);
let done = 0;
let steps = 1;
const progress = (text: string) => post({ type:'progress', text, done, steps });

function canvas(w:number,h:number) {
  const ctx = new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
  if (!ctx) throw new Error('Image processing is unavailable. Try a current browser.');
  ctx.imageSmoothingQuality='high';
  return ctx;
}

function quality(image: ImageBitmap) {
  const c = canvas(144,144);
  c.drawImage(image,0,0,144,144);
  return limitations(c.getImageData(0,0,144,144).data,image.width,image.height);
}

function checkMark(image: ImageBitmap) {
  const {width:w,height:h}=image;
  if (Math.min(w,h) < 300) return null;
  const side = Math.round(Math.min(w,h)/5);
  const c = canvas(160,160);
  c.drawImage(image,w-side,h-side,side,side,0,0,160,160);
  const rect = cornerHint(c.getImageData(0,0,160,160).data,160);
  if (!rect) return null;
  return {x:1-(1-rect.x)*side/w, y:1-(1-rect.y)*side/h, width:rect.width*side/w,height:rect.height*side/h};
}

async function resave(image:ImageBitmap) {
  // Bound working memory on phones. Use a downsampled JPEG for large originals.
  const scale = Math.min(1,2048/Math.max(image.width,image.height));
  const c = canvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
  c.fillStyle = 'white';
  c.fillRect(0,0,c.canvas.width,c.canvas.height);
  c.drawImage(image,0,0,c.canvas.width,c.canvas.height);
  const jpg = await c.canvas.convertToBlob({type:'image/jpeg', quality:0.75});
  if (jpg.type !== 'image/jpeg') throw new Error('The browser cannot make the comparison copy.');
  return createImageBitmap(jpg);
}

const means = [0.485,0.456,0.406], deviations = [0.229,0.224,0.225];
function preprocess(img:ImageBitmap,id:ModelID,view?:Rect) {
  const size = id === 'frontier' ? 384 : id === 'smaug' ? 528 : 256;
  const short = Math.min(img.width,img.height);
  const resize = id === 'frontier' ? 440 : id === 'smaug' ? Math.min(576,Math.max(528,short)) : 256;
  const span = size * short / resize;
  const width = span/img.width, height = span/img.height;
  const window = view ?? { x:(1-width)/2, y:(1-height)/2, width, height };
  const c = canvas(size,size);
  c.fillStyle='white';
  c.fillRect(0,0,size,size);
  c.drawImage(img,window.x*img.width,window.y*img.height,window.width*img.width,window.height*img.height,0,0,size,size);
  const pixels = c.getImageData(0,0,size,size).data;
  const area = size*size;
  const data = new Float32Array(3*area);
  for (let channel=0;channel<3;channel++) {
    for (let i=0; i<area; i++) {
      const value = pixels[i*4+channel]!/255;
      data[channel*area+i] = id === 'frontier' ? (value-means[channel]!)/deviations[channel]! : value;
    }
  }
  return {size,data,window};
}

async function score(ort:typeof Ort, session:Ort.InferenceSession, image:ImageBitmap, id:ModelID, view?:Rect) {
  const {size,data,window} = preprocess(image,id,view);
  const input = new ort.Tensor('float32',data,[1,3,size,size]);
  let outputs:Ort.InferenceSession.OnnxValueMapType|undefined;
  try {
    outputs = await session.run({[session.inputNames[0]!]: input});
    const out = outputs[session.outputNames[0]!]!;
    const values = out.data as Float32Array;
    // PE exports two logits, fake first. Frontier's calibration includes a bias.
    let logit = values[0]!;
    if (id === 'pe_small') logit -= values[1]!;
    if (id === 'frontier') logit -= 0.7403357915937764;
    if (!Number.isFinite(logit)) throw new Error('Invalid model output');
    return { score:1/(1+Math.exp(-logit)), window };
  } finally {
    input.dispose();
    if (outputs) for (const value of Object.values(outputs)) value.dispose();
  }
}

async function load(id: ModelID, ort: typeof Ort) {
  const model = models.find(m => m.id === id)!;
  const verified = await readModel(model,progress);
  return ort.InferenceSession.create(verified,{
    executionProviders:['wasm'], graphOptimizationLevel:id==='smaug'?'disabled':'all'
  });
}

async function runtime() {
  const moduleUrl = new URL('./runtime/ort.wasm.min.mjs',import.meta.url);
  const ort:typeof Ort = await import(moduleUrl.href);
  ort.env.wasm.wasmPaths = new URL('./runtime/',import.meta.url).href;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4,navigator.hardwareConcurrency||2) : 1;
  ort.env.logLevel = 'error';
  return ort;
}

// Run one model over all sampled frames, then release it before loading
// the next. Re-encoding a JPEG avoids retaining a second stack of bitmaps.
async function pixels(images:ImageBitmap[], mode:Mode, video:boolean, region?:Rect): Promise<PixelReport[]> {
  const reports:PixelReport[] = images.map(img=>({
    measurements:[], views:[], failed:[], limitations:quality(img), sparkle:region ? null : checkMark(img)
  }));
  if (reports.every(r=>r.limitations.length)) return reports;
  let runtimeReady:ReturnType<typeof runtime> | undefined;
  for (const id of modelIDs(mode)) {
    const name = models.find(m=>m.id===id)!.name;
    const cost = !video && id==='frontier' ? 6 : 2;
    progress('Preparing '+name);
    let ort:typeof Ort;
    let session:Ort.InferenceSession;
    try {
      ort = await (runtimeReady ??= runtime());
      session = await load(id,ort);
    } catch (error) {
      console.warn('Pixel model unavailable:',id,error instanceof Error ? error.message.slice(0,130) : 'runtime error');
      for (const report of reports) if (!report.limitations.length) report.failed.push(id);
      done += cost * images.length;
      continue;
    }
    try {
      for (const [i,img] of images.entries()) {
        const report = reports[i]!;
        if (report.limitations.length) { done += cost; continue; }
        const prefix = video ? 'Frame '+(i+1)+' of '+images.length+' · ' : '';
        const target = done + cost;
        progress(prefix+'Inspecting with '+name);
        const jpeg = await resave(img);
        try {
          const first = await score(ort,session,img,id);
          done++;
          progress(prefix + 'Checking JPEG with ' + name);
          const second = await score(ort,session,jpeg,id);
          report.measurements.push({id,primary:first.score,resaved:second.score,window:first.window});
          if (!video && id === 'frontier') {
            // Complement the central, model-native view with two shifted crops.
            // These are sensitivity probes, not two additional model votes.
            const { width:w, height:h } = img;
            const size = Math.min(Math.min(w,h),Math.max(256, Math.round(0.66 * Math.min(w,h))));
            const width = size/w, height = size/h;
            const wide = w >= h;
            done++;
            for (const side of [0.05,0.95]) {
              const window = {x:(1-width)*(wide ? side : .5),y:(1-height)*(wide ? .5 : side),width,height};
              const label = wide ? (side<.5?'Left':'Right') : (side<.5?'Top':'Bottom');
              progress('Checking the '+label.toLowerCase()+' crop');
              const area = await score(ort,session,img,id,window);
              done++;
              const copy = await score(ort,session,jpeg,id,window);
              done++;
              report.views.push({id,window,label,primary:area.score,resaved:copy.score});
            }
          }
        } catch (error) {
          report.failed.push(id);
          console.warn('Pixel check failed:',id,error instanceof Error ? error.message.slice(0,130) : 'runtime error');
        } finally {
          jpeg.close();
          done = target;
        }
      }
    } finally {
      await session.release();
    }
  }
  return reports;
}

async function provenance(blob: Blob, format: Format): Promise<Credential> {
  progress('Reading signed Content Credentials');
  const unavailable:Credential = {status:'unavailable',action:'unspecified'};
  if (format === 'video/webm') return unavailable;
  try { return await verify(blob,format); }
  catch { return unavailable; }
}

// Keep the potentially large byte buffer out of the long-lived inspection scope.
async function identifyAndHash(source:File,video:Format|undefined) {
  const bytes=await source.arrayBuffer();
  return {format:video??identify(new Uint8Array(bytes)).format,digest:await sha256(bytes)};
}

async function inspect({source,region,clip,mode,history}: WorkerRequest) {
  const video = container(new Uint8Array(await source.slice(0,64).arrayBuffer()));
  if (video && !clip || !video && clip) throw new Error('The file format does not match the selected media.');
  if (source.size > (video ? maxVideoBytes : maxBytes)) throw new Error('Choose a photo up to 20 MB or a video up to 150 MB.');
  steps = 2 + (clip ? 0 : 4) + (clip?.frames.length ?? 1) * modelIDs(clip ? frameMode(mode) : mode).length * 2;
  done = 0;
  progress('Identifying this file');
  const prior=mode==='lite' && !region ? history : undefined;
  const {format,digest}=prior ?? await identifyAndHash(source,video);
  const blob = source.slice(0,source.size,format);
  done++;
  const credential:Credential = region ? {status:'unavailable',action:'unspecified'} : prior?.credential ?? await provenance(blob,format);
  done++;
  if (clip && video) {
    const { duration, width, height, probes } = clip;
    const images = clip.frames.map(f=>f.image);
    try {
      const results = await pixels(images,frameMode(mode),true);
      const frames:Frame[] = clip.frames.map(({time,repeatOf,image},i)=>({
        ...results[i]!, time, repeatOf, width:image.width, height:image.height
      }));
      post({type:'ready',result:{kind:'video',format:video,credential,width,height,duration,probes,frames,mode,digest}});
    } finally {
      for (const image of images) image.close();
    }
    return;
  }
  let img: ImageBitmap;
  try { img = await createImageBitmap(blob,{imageOrientation:'from-image'}); }
  catch { throw new Error('This file could not be decoded. Try another JPEG, PNG or WebP.'); }
  const {width,height} = img;
  try {
    if (width*height > maxPixels) throw new Error('Choose a photo up to 32 megapixels.');
    if (region) {
      if (!(region.x >= 0 && region.y >= 0 && region.width >= 1 && region.height >= 1 &&
            region.x+region.width <= width && region.y+region.height <= height)) throw new Error('Choose a region inside the photo.');
      const crop = await createImageBitmap(img,region.x,region.y,region.width,region.height);
      img.close();
      img = crop;
    }
    const findings = (await pixels([img],mode,false,region))[0]!;
    post({type:'ready',result:{kind:'image',...findings,credential,width,height,format:format as import('./types.ts').InputKind,digest,mode,region}});
  } finally { img.close(); }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  inspect(event.data).catch(e => post({ type:'error', message:e instanceof Error ? e.message : 'Inspection failed. Try a smaller file.' }));
};
