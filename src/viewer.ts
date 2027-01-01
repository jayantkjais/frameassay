import { announce, examples, icon, node, unit } from './ui.ts';
import type { Rect } from './types.ts';
import type { Example } from './ui.ts';

const stage = node('stage');
const view = node('viewport');
const lens = node('lens');
const cross = node('cross');
const area = node('focusArea');
const guide = node('lensLine');
const picture = node<HTMLImageElement>('picture');
export const player = node<HTMLVideoElement>('player');
const zoom = node<HTMLButtonElement>('zoom');
const expand = node<HTMLButtonElement>('expand');
const full = node<HTMLDialogElement>('full');
const hint = node('stageHint');
const between = (v: number, a:number, b:number) => Math.min(b,Math.max(a,v));
let rect: Rect | null = null;
let point = {x:0.5,y:0.5};
let example: Example | undefined;
let frameRequest = 0;

function position() {
  const w = view.clientWidth, h = view.clientHeight;
  const imageWidth = picture.hidden ? player.videoWidth : picture.naturalWidth;
  const imageHeight = picture.hidden ? player.videoHeight : picture.naturalHeight;
  const scale = Math.min(w/imageWidth,h/imageHeight);
  const width = imageWidth*scale, height = imageHeight*scale;
  return {x:(w-width)/2,y:(h-height)/2,width,height};
}

function draw() {
  frameRequest = 0;
  const box = position();
  if (!Number.isFinite(box.width) || !box.width) return;
  if (rect) {
    area.style.left = box.x+rect.x*box.width+'px';
    area.style.top = box.y+rect.y*box.height+'px';
    area.style.width = rect.width*box.width+'px';
    area.style.height = rect.height*box.height+'px';
  }
  if (lens.hidden || picture.hidden || !picture.complete || !picture.naturalWidth) return;
  const radius = lens.offsetWidth/2 + 4;
  const dx = view.clientWidth, dy = view.clientHeight;
  const x = box.x + point.x * box.width;
  const y = box.y + point.y * box.height;
  // Show the sampled point beside the enlarged detail, keeping the full
  // subject visible even when the reader is using a finger on the screen.
  const separate = !!example && dx>=410 && dy>=240;
  const gap=Math.min(dx*.32, radius*2.4);
  const lx=between(separate?x+(x<dx*.54?gap:-gap):x,radius,dx-radius);
  const ly=between(separate?y-dy*.095:y,radius,dy-radius);
  lens.style.left=lx+'px';
  lens.style.top=ly+'px';
  cross.style.left=(separate?x:lx)+'px';
  cross.style.top=(separate?y:ly)+'px';
  cross.classList.toggle('origin',separate);
  guide.hidden=!separate;
  if (separate) {
    guide.style.left=x+'px';
    guide.style.top=y+'px';
    guide.style.width=Math.hypot(lx-x,ly-y)+'px';
    guide.style.transform='rotate('+Math.atan2(ly-y,lx-x)+'rad)';
  }
  const canvas = lens.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;
  const scale = 2.8*box.width/picture.naturalWidth*canvas.width/lens.clientWidth;
  ctx.fillStyle='#182728';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(picture, canvas.width/2-point.x*picture.naturalWidth*scale,
    canvas.height/2-point.y*picture.naturalHeight*scale,picture.naturalWidth*scale,picture.naturalHeight*scale);
}

function updateSampleSize() {
  if (example) {
    const width = picture.hidden ? player.videoWidth : picture.naturalWidth;
    const height = picture.hidden ? player.videoHeight : picture.naturalHeight;
    if (width && height) {
      node('sample-kind').textContent = width+' × '+height+'  ·  '+sampleFormat(example);
    }
  }
  schedule();
}

function sampleFormat(sample: Example) {
  return sample.url.split('.').pop()!.toUpperCase();
}

function schedule() {
  if (!frameRequest) frameRequest = requestAnimationFrame(draw);
}
function setLoupe(on:boolean, passive=false) {
  lens.hidden = cross.hidden = !on;
  guide.hidden = true;
  zoom.setAttribute('aria-pressed',String(on));
  view.classList.toggle('zooming',on);
  view.tabIndex = on ? 0 : -1;
  view.setAttribute('role',on ? 'group':'presentation');
  view.classList.toggle('hinting',on && passive);
  if (on) {
    view.setAttribute('aria-label','Magnified view. Drag or press arrow keys to move. Escape to stop.');
    hint.textContent=passive?'Drag to inspect · 2.8×':'Move the lens by dragging or using arrow keys';
    if (!passive) view.focus({preventScroll:true});
  } else view.removeAttribute('aria-label');
  hint.hidden = !on;
  node('sampleTitle').hidden = on || !example || !player.hidden;
  schedule();
}

export function highlight(region?: Rect) {
  rect = region ?? null;
  area.hidden = !rect;
  if (region) {
    setLoupe(false);
    point = {x:region.x+region.width/2,y:region.y+region.height/2};
  }
  schedule();
}

export function showMedia(url:string, video:boolean, sample?:Example) {
  player.pause();
  player.onplay=null;
  example = sample;
  highlight();
  point = sample?.url==='fox.jpg' ? {x:.284,y:.321} : {x:.5,y:.5};
  zoom.hidden = picture.hidden = video;
  player.hidden = !video;
  player.removeAttribute('src');
  player.removeAttribute('poster');
  stage.dataset.media = video ? 'video' : sample ? 'sample' : 'image';
  if (video) {
    picture.removeAttribute('src');
    if (sample?.poster) player.poster = './examples/'+sample.poster;
    player.setAttribute('aria-label',sample?.alt ?? 'Selected video');
    player.src = url;
  } else {
    picture.alt = sample?.alt ?? 'Selected photo';
    picture.src = url;
  }
  player.load();
  const initial=sample?.url==='fox.jpg' && matchMedia('(min-width: 851px) and (pointer:fine)').matches;
  setLoupe(initial,true);
}

export function jump(time: number) {
  player.pause();
  player.currentTime = time;
  schedule();
}

export function prepareViewer(select: (index: number) => void) {
  node('strip').innerHTML = examples.map((sample,i) =>
    '<button class="thumb" data-example="'+i+'" aria-label="Preview '+sample.label+'" aria-pressed="'+(i===0)+'">'+
    '<img src="./examples/'+sample.url+'.thumb.jpg" alt="">'+(sample.poster ? icon('play'):'')+'</button>').join('');
  node('strip').addEventListener('click',e=>{
    const b=(e.target as Element).closest<HTMLButtonElement>('[data-example]');
    if (b) select(Number(b.dataset.example));
  });
  node('strip').addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const button = (e.target as Element).closest<HTMLButtonElement>('[data-example]');
    if (!button) return;
    const i = Number(button.dataset.example);
    const last = examples.length - 1;
    let next: number;
    switch (e.key) {
      case 'ArrowLeft': next = i === 0 ? last : i - 1; break;
      case 'ArrowRight': next = i === last ? 0 : i + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    e.preventDefault();
    if (next !== i) select(next);
    node('strip').querySelectorAll('button')[next]?.focus({preventScroll:true});
  });
  zoom.onclick = () => setLoupe(lens.hidden);
  expand.onclick = () => {
    if (full.open) { full.close(); return; }
    setLoupe(false);
    full.append(stage);
    expand.innerHTML = icon('close');
    expand.setAttribute('aria-label','Close expanded preview');
    expand.title = 'Close expanded preview';
    expand.setAttribute('aria-pressed','true');
    full.showModal();
    expand.focus();
  };
  full.onclose = () => {
    node('examples').before(stage);
    setLoupe(false);
    expand.innerHTML = icon('expand');
    expand.title = 'Expand preview';
    expand.setAttribute('aria-label',expand.title);
    expand.setAttribute('aria-pressed','false');
    expand.focus({preventScroll:true});
  };
  full.onclick = e => { if (e.target === full) full.close(); };
  const move = (e: PointerEvent) => {
    if (lens.hidden || (e.type==='pointermove' && !e.buttons && (e.pointerType==='touch' || view.classList.contains('hinting')))) return;
    if (!picture.complete || !picture.naturalWidth) return;
    const page = view.getBoundingClientRect(), box = position();
    if (!(box.width > 0)) return;
    point = {x:between((e.clientX-page.left-box.x)/box.width,0,1),y:between((e.clientY-page.top-box.y)/box.height,0,1)};
    schedule();
  };
  view.onpointerdown = e => {
    if (lens.hidden) return;
    view.classList.remove('hinting');
    view.setPointerCapture(e.pointerId);
    move(e);
  };
  view.onpointermove = e=>{ if(e.buttons) move(e); };
  view.onkeydown = e => {
    if (lens.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); setLoupe(false); zoom.focus(); return; }
    const step = e.shiftKey ? .1 : .025;
    const delta: Record<string,[number,number]> = {ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]};
    const change=delta[e.key];
    if (change) {
      e.preventDefault();
      point = {x:between(point.x+change[0],0,1),y:between(point.y+change[1],0,1)};
      announce('Lens at '+Math.round(point.x*100)+'% across, '+Math.round(point.y*100)+'% down');
      schedule();
    }
  };
  new ResizeObserver(schedule).observe(view);
  picture.onload = player.onloadedmetadata = updateSampleSize;
}

export function previewExample(index:number) {
  const item = examples[index]!;
  node('sampleName').textContent = item.label;
  node('sample-kind').textContent = sampleFormat(item);
  node('sampleIndex').textContent = unit(index+1)+' / '+unit(examples.length);
  for (const button of node('strip').querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(Number(button.dataset.example)===index));
  }
  showMedia('./examples/'+item.url,!!item.poster,item);
  announce(item.label+' selected. Choose Example report to see the recorded result.');
}
