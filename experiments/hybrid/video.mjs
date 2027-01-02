import {sampleFrame,pool} from '../trace/features.mjs';
import {capture,motion,spread} from './motion.mjs';

function wait(video, event, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const opts = {signal:listeners.signal};
    const finish = error => {
      clearTimeout(timeout);
      listeners.abort();
      error ? reject(error) : resolve();
    };
    const timeout=setTimeout(()=>finish(Error('Cannot read this clip. Try a shorter video.')),12000);
    video.addEventListener(event,()=>finish(),opts);
    video.addEventListener('error',()=>finish(Error('Cannot decode this video.')),opts);
    signal.addEventListener('abort',()=>finish(signal.reason),opts);
  });
}

export async function videoVector(file,signal,progress=()=>{}) {
  const video=document.createElement('video');
  const url=URL.createObjectURL(file);
  video.muted=video.playsInline=true;
  video.preload='metadata';
  try {
    const metadata=wait(video,'loadedmetadata',signal);
    video.src=url;
    await metadata;
    const w=video.videoWidth,h=video.videoHeight;
    if (!(video.duration>0 && video.duration<=600)) throw Error('Choose a video up to 10 minutes.');
    if(w*h>1920*1080) throw Error('Choose a video up to 1080p for this check.');
    const frames=[],changes=[];
    async function seek(time) {
      const ready=wait(video,'seeked',signal);
      video.currentTime=time;
      await ready;
    }
    for(const t of [.12,.38,.62,.88]) {
      progress(frames.length);
      await seek(t*video.duration);
      frames.push(sampleFrame(video,w,h).map(x=>+x.toPrecision(7)));
      const first=capture(video);
      await seek(t*video.duration+Math.min(.12,video.duration*.08));
      changes.push(motion(first,capture(video)));
    }
    return [...pool(frames),...spread(frames),...pool(changes),...spread(changes)];
  } finally { video.removeAttribute('src');video.load();URL.revokeObjectURL(url); }
}
