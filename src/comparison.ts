import { analyze } from './analyze.ts';
import { dimensions, differences } from './differences.ts';
import { readDemo } from './demos.ts';
import { validate } from './files.ts';
import { decide, pixelDecision } from './policy.ts';
import { credentialText } from './report.ts';
import type { Result, Still } from './types.ts';
import { bytes, escapeText, icon, node } from './ui.ts';
import type { Example } from './ui.ts';

export type Entry = {
  file:File; sample?:Example; result:Result; elapsed:number|null;
};
type Photo = Entry & {result:Still};

function photo(item:Entry):Photo {
  if (item.result.kind!=='image' || item.result.region) throw Error('Select a full still image.');
  return {...item,result:item.result};
}

async function preview(item:Photo,width:number,height:number) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if (!ctx) throw Error('Image comparison is unavailable in this browser.');
  const bitmap=await createImageBitmap(item.file.slice(0,item.file.size,item.result.format),{imageOrientation:'from-image'});
  try {
    ctx.fillStyle='white';
    ctx.fillRect(0,0,width,height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,width,height);
    return ctx.getImageData(0,0,width,height).data;
  } finally { bitmap.close(); }
}

function facts(item:Photo,id:string) {
  const {file,result:r,sample,elapsed}=item;
  const name=sample?.label??file.name;
  const verified=credentialText(r.credential)[0];
  const signed=verified+(r.credential.signer?' · '+r.credential.signer:'');
  return '<section><h3><span>'+id+'</span> <bdi>'+escapeText(name)+'</bdi></h3>'+
    '<p>'+r.width+' × '+r.height+' · '+bytes(file.size)+'</p>'+
    '<small>'+(elapsed===null?'Recorded example':'Checked on device')+'</small>'+
    '<strong>'+escapeText(decide(r).title)+'</strong>'+
    '<dl><dt>Signed history</dt><dd>'+escapeText(signed)+'</dd>'+
    '<dt>Pixels alone</dt><dd>'+escapeText(pixelDecision(r,r.mode).title)+'</dd></dl>'+
    '<button class="text-action" data-inspect="'+id+'">Report '+id+' '+icon('arrow')+'</button></section>';
}

function swipe(first:Photo,second:Photo,signal:AbortSignal) {
  const left=node<HTMLImageElement>('photoA');
  const right=node<HTMLImageElement>('photoB');
  const bounds=node('curtain');
  const slide=node<HTMLInputElement>('split');
  const layers=node('layers');
  const heat=node<HTMLCanvasElement>('difference');
  const button=node<HTMLButtonElement>('delta');
  const description=node('diffInfo');
  const labels=node('labels');
  const {width,height,aligned}=dimensions(first.result.width,first.result.height,second.result.width,second.result.height);
  const urls=[first,second].map(x=>URL.createObjectURL(x.file.slice(0,x.file.size,x.result.format)));
  signal.addEventListener('abort',()=>urls.forEach(url=>URL.revokeObjectURL(url)),{once:true});
  left.src=urls[0]!;
  right.src=urls[1]!;
  const update=()=>{
    const v=slide.valueAsNumber;
    bounds.style.setProperty('--split',v+'%');
    slide.setAttribute('aria-valuetext','A '+v+' percent, B '+(100-v)+' percent');
    left.hidden=v===0;
    right.hidden=v===100;
  };
  const move=(e:PointerEvent)=>{
    const b=bounds.getBoundingClientRect();
    slide.value=String(Math.round(100*(e.clientX-b.left)/b.width));
    update();
  };
  bounds.onpointerdown=e=>{
    if (slide.disabled) return;
    bounds.setPointerCapture(e.pointerId);
    move(e);
  };
  bounds.onpointermove=e=>{if (bounds.hasPointerCapture(e.pointerId)) move(e);};
  slide.oninput=update;
  update();
  if(first.result.digest===second.result.digest) {
    description.textContent='Same file. The byte fingerprints match, even if the names differ.';
    return;
  }
  if (!aligned) {
    description.textContent='The aspect ratios differ. Each preview keeps its shape, so the pixel difference view is unavailable.';
    return;
  }
  const generate=async()=>{
    const a=await preview(first,width,height);
    signal.throwIfAborted();
    const b=await preview(second,width,height);
    signal.throwIfAborted();
    const {mean,overlay}=differences(a,b);
    heat.width=width;
    heat.height=height;
    const ctx=heat.getContext('2d');
    if (!ctx) throw Error('No canvas');
    ctx.putImageData(new ImageData(overlay,width,height),0,0);
    const metric=mean>0&&mean<.01?'under 0.01':mean.toFixed(2);
    const message='Different files. Average channel difference on '+width+' × '+height+' previews is '+metric+' out of 255.';
    description.textContent=message;
    button.hidden=false;
    button.onclick=()=>{
      const show=heat.hidden;
      button.setAttribute('aria-pressed',String(show));
      button.textContent=show?'Back to split view':'Show differences';
      heat.hidden=!show;
      slide.disabled=layers.hidden=labels.hidden=show;
      bounds.classList.toggle('show-difference',show);
      description.textContent=show?'Absolute RGB differences, brightened 6×. Even a routine resize or JPEG save can leave marks.':message;
    };
  };
  void generate().catch(()=>{if (!signal.aborted) description.textContent='Different files. The difference preview could not be drawn.';});
}

export function compareDialog(onSelect:(item:Entry)=>void) {
  const dialog=node<HTMLDialogElement>('pair');
  const body=node('pairBody');
  let job:AbortController|undefined;
  let pair:[Photo,Photo]|undefined;
  function clear() {
    job?.abort();
    job=undefined;
    body.replaceChildren();
  }
  function close() { clear();dialog.close(); }
  dialog.onclose=()=>{if (!dialog.open) clear();};
  node('pairDismiss').onclick=close;
  function start() {
    clear();
    job=new AbortController();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    node('pairDismiss').focus();
    return job.signal;
  }
  function present(a:Photo,b:Photo,signal:AbortSignal) {
    pair=[a,b];
    body.innerHTML=`<div class="pair-grid">
      <figure>
        <div id="curtain">
          <div id="layers">
            <img id="photoB" alt="Second photo" draggable="false">
            <img id="photoA" alt="First photo" draggable="false">
            <span class="divider"></span>
          </div>
          <canvas hidden id="difference" aria-label="Amplified RGB differences"></canvas>
        </div>
        <label id="labels" for="split"><b>A</b> Drag or use arrow keys <b>B</b></label>
        <input type="range" id="split" min="0" max="100" value="50" aria-label="Reveal more of the first image">
        <figcaption id="diffInfo" aria-live="polite"></figcaption>
        <button class="text-action" id="delta" hidden aria-pressed="false">Show differences</button>
      </figure>
      <div><div class="pair-stats">${facts(a,'A')}${facts(b,'B')}</div>
        <p class="caution">Each result applies only to its own file. Similar pictures can have different histories. A difference does not establish an AI edit.</p>
      </div></div>`;
    swipe(a,b,signal);
    for (const el of body.querySelectorAll<HTMLButtonElement>('[data-inspect]')) {
      el.onclick=()=>{ close();onSelect(el.dataset.inspect==='A'?a:b); };
    }
  }
  async function compare(first:Entry, second:File|Example) {
    const signal=start();
    body.innerHTML='<div class="progress"><p id="pairStep" role="status">Opening second photo…</p>'+
      '<progress aria-label="Comparison progress" id="pairProgress" max="1"></progress>'+
      '<button class="button secondary" id="pairCancel">Cancel</button></div>';
    node('pairCancel').onclick=close;
    try {
      const a=photo(first);
      let b:Photo;
      if (second instanceof File) {
        const format=await validate(second);
        if (format.video) throw Error('Choose a second still image, such as a JPEG, PNG or WebP.');
        signal.throwIfAborted();
        const startTime=performance.now();
        const result=await analyze(second,{signal,mode:a.result.mode,update:(text,fraction)=>{
          if (signal.aborted) return;
          node('pairStep').textContent=text;
          node<HTMLProgressElement>('pairProgress').value=fraction;
        }});
        b=photo({file:second,result,elapsed:performance.now()-startTime});
      } else {
        const {file,result}=await readDemo(second,signal);
        b=photo({file,sample:second,result,elapsed:null});
      }
      signal.throwIfAborted();
      present(a,b,signal);
    } catch (error) {
      if(signal.aborted) return;
      body.innerHTML='<p role="alert">'+escapeText(error instanceof Error?error.message:'Could not compare these files.')+'</p>'+
        '<button class="text-action" id="pairReturn">Return to the first photo</button>';
      node('pairReturn').onclick=close;
    }
  }
  return {
    compare,
    reset:()=>{pair=undefined; if (dialog.open) close();else clear();},
    related:(item:Entry)=>!!pair?.some(x=>x.result===item.result),
    show:()=>{ if(pair) present(...pair,start()); }
  };
}
