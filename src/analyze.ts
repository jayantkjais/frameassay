import { signedHistory } from './preflight.ts';
import type { HistoryCheck } from './preflight.ts';
import { validate } from './files.ts';
import { describe, distance, intervals, select } from './sample.ts';
import type { Probe } from './sample.ts';
import type { Capture, Mode, Rect, Result, Sampling, VideoKind, WorkerMessage, WorkerRequest } from './types.ts';

export interface Options {
  signal: AbortSignal;
  update: (text: string, fraction: number) => void;
  mode: Mode;
  region?: Rect;
  preview?: (thumbnails: string[]) => void;
}

function waitFor(video: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve,reject) => {
    const timer = window.setTimeout(() => finish(new Error('Could not seek through this video. Try a shorter MP4.')),12000);
    const finish = (error?: Error) => {
      clearTimeout(timer);
      video.removeEventListener(event,ready);
      video.removeEventListener('error',failed);
      signal.removeEventListener('abort',cancelled);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error('This browser could not decode the video. Try MP4 with H.264 or WebM.'));
    const cancelled = () => finish(signal.reason);
    signal.addEventListener('abort',cancelled,{once:true});
    video.addEventListener(event,ready,{once:true});
    video.addEventListener('error',failed,{once:true});
    if (video.error) failed();
    else if (signal.aborted) cancelled();
  });
}

function surface(width:number, height:number) {
  const c = document.createElement('canvas');
  c.width=width;
  c.height=height;
  const ctx = c.getContext('2d',{willReadFrequently:true,alpha:false});
  if (!ctx) throw new Error('Video processing is unavailable. Try a current browser.');
  ctx.imageSmoothingQuality='high';
  return ctx;
}

async function seek(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!video.seeking && video.readyState >= 2 && time === video.currentTime) return;
  const ready = waitFor(video,'seeked',signal);
  video.currentTime = time;
  await ready;
}

async function capture(file:File, format:VideoKind, { signal, mode, update, preview }:Options):Promise<Sampling> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(file.slice(0,file.size,format));
  const frames: Capture[] = [];
  const thumbnails: string[] = [];
  try {
    update('Reading video duration',0);
    const loaded = waitFor(video,'loadedmetadata',signal);
    video.src = url;
    await loaded;
    const {duration, videoWidth:width, videoHeight:height} = video;
    if (!width || !height || width*height > 16777216 || Math.max(width,height) > 8192) {
      throw new Error('Choose a video at up to 16 megapixels per frame. A 4K recording works.');
    }
    const groups = intervals(duration,mode === 'extended');
    const scale = Math.min(1, 1280/Math.max(width,height));
    const raw = surface(Math.max(1,Math.round(width*scale)), Math.max(1,Math.round(height*scale)));
    const small = surface(32,18);
    const thumb = surface(196,Math.max(1,Math.min(320,Math.round(196*height/width))));
    const chosen:Probe[] = [];
    const total = groups.flat().length;
    let probes = 0;
    for (const group of groups) {
      const batch:Probe[] = [];
      for (const time of group) {
        await seek(video,time,signal);
        small.drawImage(video,0,0,32,18);
        batch.push(describe(small.getImageData(0,0,32,18).data,time));
        update('Choosing frames · '+(++probes)+' of '+total, 0.15*probes/total);
      }
      const candidate = select(batch,chosen.at(-1));
      const duplicate = chosen.findIndex(p => distance(p,candidate) < 2.5);
      chosen.push(candidate);
      await seek(video,candidate.time,signal);
      raw.drawImage(video,0,0,raw.canvas.width,raw.canvas.height);
      thumb.drawImage(raw.canvas,0,0,thumb.canvas.width,thumb.canvas.height);
      thumbnails.push(thumb.canvas.toDataURL('image/jpeg',0.84));
      frames.push({time:candidate.time,image:await createImageBitmap(raw.canvas),
        repeatOf:duplicate >= 0 ? duplicate : undefined});
    }
    preview?.(thumbnails);
    return {duration,probes,frames,format,width,height};
  } catch (error) {
    for (const f of frames) f.image.close();
    throw error;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

// Keep the signed reader and its full-file buffer out of the pixel worker.
// Only trust the fresh result for this File. Imported reports cannot enter here.
export async function analyzeLite(source:File, options:Options):Promise<Result | HistoryCheck> {
  if (options.mode!=='lite' || options.region) throw Error('Expected a whole-file Lite check.');
  const {signal,update}=options;
  const {format}=await validate(source);
  signal.throwIfAborted();
  if (format==='video/webm') return inspect(source,options);
  update('Reading signed Content Credentials',0);
  let history:HistoryCheck;
  try {
    history=await signedHistory(source,signal);
  } catch {
    signal.throwIfAborted();
    return inspect(source,options);
  }
  signal.throwIfAborted();
  const {status,action}=history.credential;
  if (status==='trusted' && (action==='generated' || action==='edited')) return history;
  return inspect(source,options,history);
}

export function analyze(source:File, options:Options) {
  return inspect(source,options);
}

async function inspect(source: File, options: Options, history?:HistoryCheck): Promise<Result> {
  const {signal,update,mode,region} = options;
  signal.throwIfAborted();
  if (!globalThis.isSecureContext || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('Open FrameAssay on localhost or HTTPS in an up-to-date browser.');
  }
  const description = await validate(source);
  signal.throwIfAborted();
  const clip = description.video ? await capture(source,description.format,options) : undefined;
  const start = clip ? 0.15 : 0;
  let cleanup = () => {};
  let owned: Worker | undefined;
  try {
    signal.throwIfAborted();
    const worker = owned = new Worker(new URL('./inspect.js',import.meta.url),{type:'module'});
    return await new Promise<Result>((resolve,reject) => {
      const cancel = () => reject(signal.reason);
      const timeout = () => reject(new Error('The analysis stopped responding. Try standard mode or a smaller file.'));
      let timer = window.setTimeout(timeout,90000);
      signal.addEventListener('abort',cancel,{once:true});
      worker.onmessage = ({data}:MessageEvent<WorkerMessage>) => {
        clearTimeout(timer);
        if (signal.aborted) return;
        if (data.type === 'progress') {
          timer = window.setTimeout(timeout,90000);
          update(data.text,start+(1-start)*data.done/data.steps);
        } else if (data.type === 'error') reject(new Error(data.message));
        else resolve(data.result);
      };
      worker.onerror = () => reject(new Error('The inspection worker stopped. Retry with fewer tabs open.'));
      worker.onmessageerror = () => reject(new Error('The browser could not transfer the video frames.'));
      cleanup = () => {
        signal.removeEventListener('abort',cancel);
        clearTimeout(timer);
      };
      const request: WorkerRequest = {source,clip,mode,region,history};
      if (signal.aborted) cancel();
      else worker.postMessage(request,clip?.frames.map(f=>f.image) ?? []);
    });
  } finally {
    cleanup();
    owned?.terminate();
    clip?.frames.forEach(f => f.image.close());
  }
}
