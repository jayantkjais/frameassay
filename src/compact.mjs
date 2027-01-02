import { validate } from './files.ts';
import { pool, sampleFrame } from '../experiments/trace/features.mjs';
import { texture } from '../experiments/trace/score.mjs';
import model from '../experiments/trace/compact.json';

const picker = document.querySelector('#media');
const status = document.querySelector('#message');
const clear = document.querySelector('#clear');
const choose = document.querySelector('#pick');
let active;

function measure(source, width, height) {
  return sampleFrame(source, width, height).map(x => +x.toPrecision(7));
}

function ready(video, event, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const opts = { signal: listeners.signal };
    const finish = error => {
      clearTimeout(timeout);
      listeners.abort();
      error ? reject(error) : resolve();
    };
    const timeout = setTimeout(() => finish(Error('Could not read this clip in time. Try a shorter video.')), 15000);
    video.addEventListener(event, () => finish(), opts);
    video.addEventListener('error', () => finish(Error('This browser could not decode the video.')), opts);
    signal.addEventListener('abort', () => finish(signal.reason), opts);
  });
}

async function clip(file, signal) {
  const video = document.createElement('video');
  const address = URL.createObjectURL(file);
  video.muted = video.playsInline = true;
  video.preload = 'metadata';
  try {
    const metadata = ready(video, 'loadedmetadata', signal);
    video.src = address;
    await metadata;
    if (!(video.duration > 0 && video.duration <= 600)) throw Error('Use a clip up to 10 minutes.');
    const w = video.videoWidth, h = video.videoHeight;
    if (w * h > 1920 * 1080) throw Error('Choose a video up to 1080p for this check.');
    const frames = [];
    for (const fraction of [.12, .38, .62, .88]) {
      status.textContent = 'Reading frame ' + (frames.length + 1) + ' of 4…';
      const sought = ready(video, 'seeked', signal);
      video.currentTime = video.duration * fraction;
      await sought;
      frames.push(measure(video, w, h));
    }
    return pool(frames);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(address);
  }
}

async function photo(file, info, signal) {
  if (info.width * info.height > 13000000) throw Error('Choose a photo up to 13 megapixels for this check.');
  const image = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    return measure(image, image.width, image.height);
  } finally {
    image.close();
  }
}

choose.onclick = () => picker.click();
clear.onclick = () => {
  active?.abort();
  active = undefined;
  status.textContent = '';
  clear.hidden = true;
  choose.disabled = false;
  choose.focus();
};

picker.onchange = async () => {
  const file = picker.files[0];
  picker.value = '';
  if (!file || active) return;
  const job = active = new AbortController();
  choose.disabled = true;
  clear.hidden = false;
  clear.textContent = 'Cancel';
  status.textContent = 'Reading file…';
  try {
    const info = await validate(file);
    job.signal.throwIfAborted();
    const vector = info.video ? await clip(file, job.signal) : await photo(file, info, job.signal);
    if (active !== job) return;
    const flagged = texture(vector, info.video ? model.video : model.image) >= 0;
    status.textContent = flagged
      ? 'Texture flag. Some sampled patterns resemble generated media. Real files can trigger this too.'
      : 'Inconclusive. No texture flag. This model misses many generated files.';
  } catch (error) {
    if (active === job) status.textContent = error instanceof TypeError || error instanceof DOMException
      ? 'Could not read the pixels. Try a different file or browser.' : error.message;
  } finally {
    if (active === job) {
      active = undefined;
      clear.textContent = 'Clear';
      choose.disabled = false;
    }
  }
};
