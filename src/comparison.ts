import { analyze } from './analyze.ts';
import { dimensions, differences, describePreview } from './differences.ts';
import type { PreviewCheck } from './differences.ts';
import { checkExport, explainExport, exportDirections, simulateSave, simulationNote } from './jpeg.ts';
import type { ExportCheck, Simulation } from './jpeg.ts';
import { comparisonData } from './pair.ts';
import { printableComparison } from './paper.ts';
import { readDemo } from './demos.ts';
import { validate } from './files.ts';
import { decide, pixelDecision } from './policy.ts';
import { credentialText } from './report.ts';
import type { Result, Still } from './types.ts';
import { bytes, download, escapeText, icon, node } from './ui.ts';
import type { Example } from './ui.ts';

export type Entry = {
  file:File; sample?:Example; result:Result; elapsed:number|null; simulation?:Simulation;
};
type Photo = Entry & {result:Still};
type Pair = {a:Photo; b:Photo; replay?:ExportCheck};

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
  const name=item.simulation?'JPEG copy':sample?.label??file.name;
  const verified=credentialText(r.credential)[0];
  const signed=verified+(r.credential.signer?' · '+r.credential.signer:'');
  return '<section><h3><span>'+id+'</span> <bdi>'+escapeText(name)+'</bdi></h3>'+
    '<p>'+r.width+' × '+r.height+' · '+bytes(file.size)+'</p>'+
    '<small>'+(item.simulation?'Simulated here':elapsed===null?'Recorded example':'Checked on device')+'</small>'+
    '<strong>'+escapeText(decide(r).title)+'</strong>'+
    '<dl><dt>Signed history</dt><dd>'+escapeText(signed)+'</dd>'+
    '<dt>Pixels alone</dt><dd>'+escapeText(pixelDecision(r,r.mode).title)+'</dd></dl>'+
    '<button class="text-action" data-inspect="'+id+'">Report '+id+' '+icon('arrow')+'</button></section>';
}

async function swipe(first:Photo,second:Photo,signal:AbortSignal):Promise<PreviewCheck> {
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
  if (first.result.digest===second.result.digest) return {status:'identical'};
  if (!aligned) return {status:'different-shape'};
  try {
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
    const measurement:PreviewCheck={status:'measured',width,height,meanAbsoluteRGB:mean};
    const message=describePreview(measurement);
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
    return measurement;
  } catch {
    return {status:'unavailable'};
  }
}

function offerResave(pair:Pair,signal:AbortSignal) {
  const {a,b}=pair;
  if (b.simulation) {
    const verified=a.result.credential.status==='trusted' && b.result.credential.status==='missing';
    const original=pixelDecision(a.result,a.result.mode);
    const copy=pixelDecision(b.result,b.result.mode);
    const observation=verified?'Only A retains its signed history':
      original.kind===copy.kind?'The pixel finding stayed the same':'The pixel finding changed';
    node('resave').hidden=false;
    node('resaveNote').innerHTML='<strong>'+observation+'</strong>'+escapeText(simulationNote(b.simulation));
    node('tryResave').hidden=true;
    return;
  }
  const choices=exportDirections(a.result,b.result);
  if (!choices.length) return;
  const box=node('resave');
  const status=node('resaveNote');
  const action=node<HTMLButtonElement>('tryResave');
  const save=node<HTMLButtonElement>('savePair');
  box.hidden=false;
  const direction=choices.length===1?choices[0]!.from+' to '+choices[0]!.to:'in both directions';
  const hint='Try six JPEG settings '+(choices.length===1?'from ':'')+direction+' on this device. Only an exact byte match counts.';
  const label=icon('flip')+' Test JPEG export';
  const display=(result:ExportCheck)=>{
    const [title,body]=explainExport(result);
    status.innerHTML='<strong>'+escapeText(title)+'</strong>'+escapeText(body);
    if (document.activeElement===action) status.focus({preventScroll:true});
    action.hidden=true;
  };
  if (pair.replay) { display(pair.replay); return; }
  status.textContent=hint;
  action.innerHTML=label;
  let worker:AbortController|undefined;
  action.onclick=async()=>{
    if (worker) { worker.abort();return; }
    const run=worker=new AbortController();
    const stop=()=>run.abort();
    signal.addEventListener('abort',stop,{once:true});
    save.disabled=true;
    action.textContent='Cancel export test';
    status.textContent='Preparing temporary JPEGs…';
    try {
      const result=await checkExport(a,b,run.signal,(step,count)=>{
        status.textContent='Comparing export '+step+' of '+count+'…';
      });
      run.signal.throwIfAborted();
      pair.replay=result;
      display(result);
    } catch {
      if (!signal.aborted) status.textContent=run.signal.aborted?'Test canceled. '+hint:
        'The export test could not finish. Check that both files are still available and try again.';
    } finally {
      signal.removeEventListener('abort',stop);
      worker=undefined;
      if (!signal.aborted) {
        action.innerHTML=label;
        save.disabled=false;
      }
    }
  };
}

function prepareExport(pair:Pair,check:PreviewCheck,signal:AbortSignal) {
  const {a,b}=pair;
  const menu=node<HTMLDialogElement>('more');
  const button=node<HTMLButtonElement>('savePair');
  button.disabled=false;
  const input=({file,result,elapsed,simulation}:Photo)=>({result,elapsed,simulation,sizeBytes:file.size});
  menu.addEventListener('click',event=>{
    const choice=(event.target as Element).closest<HTMLElement>('[data-pair-save]')?.dataset.pairSave;
    if (choice!=='html' && choice!=='json') return;
    const content=choice==='html'?printableComparison(input(a),input(b),check,pair.replay):
      JSON.stringify(comparisonData(input(a),input(b),check,pair.replay),null,2)+'\n';
    const name='comparison-'+a.result.digest.slice(0,12)+'-'+b.result.digest.slice(0,12);
    download(name,content,choice);
    menu.close();
    node('pairStatus').textContent='Comparison prepared for download.';
  },{signal});
}

export function compareDialog(onSelect:(item:Entry)=>void) {
  const dialog=node<HTMLDialogElement>('pair');
  const body=node('pairBody');
  let job:AbortController|undefined;
  let pair:Pair|undefined;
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
  function present(item:Pair,signal:AbortSignal) {
    pair=item;
    const {a,b}=item;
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
        <div id="resave" hidden>
          <p id="resaveNote" role="status" tabindex="-1"></p>
          <button class="text-action" id="tryResave"></button>
        </div>
        <p class="caution">Each result applies to its own file. A difference does not establish an AI edit.</p>
        <button class="button secondary" id="savePair" data-info="savePair" disabled>${icon('down')} Save comparison</button>
        <span role="status" id="pairStatus" class="sr"></span>
      </div></div>`;
    void swipe(a,b,signal).then(check=>{
      if (signal.aborted) return;
      node('diffInfo').textContent=describePreview(check);
      prepareExport(item,check,signal);
      offerResave(item,signal);
    });
    for (const el of body.querySelectorAll<HTMLButtonElement>('[data-inspect]')) {
      el.onclick=()=>{ close();onSelect(el.dataset.inspect==='A'?a:b); };
    }
  }
  async function compare(first:Entry, second:File|Example|'simulate') {
    const signal=start();
    body.innerHTML='<div class="progress"><p id="pairStep" role="status">Opening second photo…</p>'+
      '<progress aria-label="Comparison progress" id="pairProgress" max="1"></progress>'+
      '<button class="button secondary" id="pairCancel">Cancel</button></div>';
    node('pairCancel').onclick=close;
    try {
      const a=photo(first);
      let b:Photo;
      let simulation:Simulation|undefined;
      if (second==='simulate') {
        node('pairStep').textContent='Preparing temporary JPEG…';
        const saved=await simulateSave(a,signal);
        simulation=saved.simulation;
        second=saved.file;
      }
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
        b=photo({file:second,result,simulation,elapsed:performance.now()-startTime});
      } else {
        const {file,result}=await readDemo(second,signal);
        b=photo({file,sample:second,result,elapsed:null});
      }
      signal.throwIfAborted();
      present({a,b},signal);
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
    related:(item:Entry)=>!!pair && (pair.a.result===item.result || pair.b.result===item.result),
    show:()=>{ if(pair) present(pair,start()); }
  };
}
