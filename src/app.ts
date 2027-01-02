import { quickCheck } from './quick.ts';
import { analyze, analyzeLite } from './analyze.ts';
import { setupDialogs } from './about.ts';
import { setupMatcher } from './matcher.ts';
import type { Simulation } from './jpeg.ts';
import { compareDialog } from './comparison.ts';
import { copyExample, readDemo } from './demos.ts';
import { renderHistory, signedHistory } from './signed.ts';
import type { HistoryCheck } from './signed.ts';
import { setupGuide } from './guide.ts';
import { validate } from './files.ts';
import { firstFrame, frameMarkup, renderReport, timeline, exportData, scope } from './report.ts';
import type { Origin } from './report.ts';
import { printable } from './paper.ts';
import { regionEditor } from './region.ts';
import { announce, bytes, download, duration, escapeText, examples, icon, node } from './ui.ts';
import type { Example } from './ui.ts';
import { highlight, jump, player, prepareViewer, previewExample, showMedia } from './viewer.ts';
import type { Mode, Rect, Result } from './types.ts';

// Reuse the public browser pipeline for the reproducibility runner.
export { analyze };
export { decide, pixelDecision, ruleVersion } from './policy.ts';

interface Selection {
  file:File;
  sample?:Example;
  origin?:Origin;
  simulation?:Simulation;
}
interface Inspection extends Selection {
  result:Result;
  elapsed:number|null;
  thumbnails:string[];
  selected:number;
  parent?:Inspection;
}

const input = node<HTMLInputElement>('choose');
const panel = node('analysis');
const status = node('error');
const work = node('workbench');
const timelineBox = node('timeline');
const areaBox = node('inspectArea');
const info = node('fileInfo');
const theme = window.matchMedia('(prefers-color-scheme: dark)');
let index = 0;
let blobURL = '';
let controller: AbortController | undefined;
let current: Inspection | undefined;
let historyResult: {file:File;report:HistoryCheck}|undefined;
const quickMode=node<HTMLInputElement>('quick');
const liteMode=node<HTMLInputElement>('lite');
const historyMode=node<HTMLInputElement>('onlySigned');
const extendedMode=node<HTMLInputElement>('extended');
const standardMode=node<HTMLInputElement>('standard');
let retry: (()=>void) | undefined;
const second=node<HTMLInputElement>('second');
const comparison=compareDialog(entry=>{
  render({...entry,selected:0,thumbnails:[]},true);
});
const isWeb=location.protocol==='https:';

function clearAddress() {
  if (location.search || location.hash) history.replaceState(null,'',location.pathname);
}

function setTheme(dark:boolean) {
  document.documentElement.dataset.theme = dark?'dark':'light';
  node('theme').setAttribute('aria-label',dark?'Use light theme':'Use dark theme');
  node('theme').innerHTML = icon(dark?'sun':'moon');
}

function appearance() {
  let pref:string|null=null;
  try {pref=localStorage.getItem('frameassay-theme');} catch { /* Optional. */ }
  setTheme(pref ? pref === 'dark':theme.matches);
  theme.onchange = () => {if (!pref) setTheme(theme.matches);};
  node('theme').onclick = () => {
    const dark = document.documentElement.dataset.theme!=='dark';
    setTheme(dark);
    pref=dark?'dark':'light';
    try {localStorage.setItem('frameassay-theme',pref);} catch { /* Optional. */ }
  };
}

function revoke() {
  if (blobURL) URL.revokeObjectURL(blobURL);
  blobURL='';
}

function begin() {
  controller?.abort();
  const launch=node<HTMLButtonElement>('run');
  if (launch.disabled) {
    launch.disabled=false;
    launch.innerHTML='View report '+icon('arrow');
  }
  const job = new AbortController();
  controller = job;
  status.hidden = true;
  status.replaceChildren();
  retry = undefined;
  return job;
}

function reset(focus=false) {
  controller?.abort();
  controller=undefined;
  node<HTMLButtonElement>('run').disabled=false;
  node('run').innerHTML='View report '+icon('arrow');
  current=undefined;
  historyResult=undefined;
  comparison.reset();
  clearAddress();
  retry=undefined;
  revoke();
  work.classList.remove('reviewing');
  panel.hidden=info.hidden=timelineBox.hidden=areaBox.hidden=status.hidden=true;
  node('intro').hidden=node('examples').hidden=node('guide').hidden=false;
  for (const el of [panel,timelineBox,areaBox,info,status]) el.replaceChildren();
  input.value='';
  previewExample(index);
  if (focus) {
    document.querySelector<HTMLButtonElement>('[data-choose]')!.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}

function problem(message:string,again?:()=>void) {
  retry=again;
  status.innerHTML = '<span>'+escapeText(message)+'</span>'+
    (again ? '<button id="retry">Try again</button>':'')+'<button id="dismiss" aria-label="Dismiss">'+icon('close')+'</button>';
  status.hidden = false;
  if (again) node('retry').onclick = () => retry?.();
  node('dismiss').onclick = () => {status.hidden=true;retry=undefined;status.replaceChildren();};
  status.focus();
}

function selectMedia(selection:Selection,format:string) {
  revoke();
  blobURL = URL.createObjectURL(selection.file.slice(0,selection.file.size,format));
  showMedia(blobURL,format.startsWith('video/'));
  node('intro').hidden=node('examples').hidden=node('guide').hidden=true;
  header(selection);
  info.hidden=panel.hidden=false;
  timelineBox.hidden=areaBox.hidden=true;
  timelineBox.replaceChildren();
  areaBox.replaceChildren();
  work.classList.add('reviewing');
  window.scrollTo(0,0);
}

function header(s: Selection,result?: Result) {
  const name = s.origin ? 'Frame at '+duration(s.origin.time) : s.sample?.label ?? s.file.name;
  const dims = result ? result.width+' × '+result.height+' · ' : '';
  const meta = result?.kind==='video' ? duration(result.duration)+' · ' : '';
  info.innerHTML = '<div><strong dir="auto">'+escapeText(name)+'</strong><span>'+meta+dims+bytes(s.file.size)+'</span></div>'+
    (s.sample && !s.origin ? '<details><summary>Example source</summary><p>'+escapeText(s.sample.description)+'</p></details>' : '');
}

function progress(text:string,fraction:number) {
  node('step').textContent=text;
  node<HTMLProgressElement>('progress').value = Math.min(1,fraction);
}

function highlightSelected(item: Inspection) {
  const {result:r}=item;
  if (r.kind==='image' && r.region) {
    const b=r.region;
    highlight({x:b.x/r.width,y:b.y/r.height,width:b.width/r.width,height:b.height/r.height});
  } else highlight();
}

function bindEvidence(item: Inspection) {
  const {result:r}=item;
  const frame = r.kind==='video' ? r.frames[item.selected]! : r;
  const measurements=[...frame.measurements,...frame.views];
  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-view]')) {
    btn.onclick = () => {
      const active = btn.getAttribute('aria-pressed')==='true';
      const region = document.getElementById('region') as HTMLDetailsElement | null;
      if (region?.open) region.open=false;
      for (const other of panel.querySelectorAll('[data-view]')) other.setAttribute('aria-pressed','false');
      if (active) { highlightSelected(item); return; }
      btn.setAttribute('aria-pressed','true');
      if (r.kind==='video') jump(r.frames[item.selected]!.time);
      if (btn.dataset.view==='mark') highlight(frame.sparkle ?? undefined);
      else highlight(scope(measurements[Number(btn.dataset.view)]!,r));
      if (matchMedia('(max-width: 850px)').matches) node('stage').scrollIntoView({block:'center'});
    };
  }
}

function selectFrame(item: Inspection, i: number) {
  const r=item.result;
  if (r.kind!=='video') return;
  item.selected=i;
  jump(r.frames[i]!.time);
  highlight();
  for (const other of timelineBox.querySelectorAll<HTMLElement>('[data-frame]')) other.setAttribute('aria-pressed',String(Number(other.dataset.frame)===i));
  node('readings').innerHTML=frameMarkup(r,i);
  bindEvidence(item);
  announce('Showing readings at '+duration(r.frames[i]!.time));
}

async function inspectCurrent(item: Inspection) {
  if (player.readyState < 2 || player.seeking) {problem('Wait for the video to load and try again.');return;}
  player.pause();
  const time = player.currentTime;
  const scale = Math.min(1,2048/Math.max(player.videoWidth,player.videoHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(player.videoWidth*scale));
  canvas.height=Math.max(1,Math.round(player.videoHeight*scale));
  const ctx=canvas.getContext('2d');
  if (!ctx) {problem('This browser could not capture the frame.');return;}
  ctx.drawImage(player,0,0,canvas.width,canvas.height);
  const image = await new Promise<Blob|null>(ok => canvas.toBlob(ok,'image/png'));
  if (current!==item || controller) return;
  if (!image) {problem('The browser could not extract that frame.');return;}
  await run({file:new File([image],'frame.png',{type:'image/png'}),origin:{time,videoSha256:item.result.digest}},item.result.mode==='lite'?'lite':'standard',undefined,item);
}

function exportReport(item:Inspection, html:boolean) {
  const {result,elapsed,origin,simulation}=item;
  const payload=html ? printable(result,origin,elapsed===null,simulation) : JSON.stringify(exportData(result,elapsed,origin,simulation),null,2)+'\n';
  const area=result.kind==='image' ? result.region : undefined;
  const part=(simulation?'-simulation':'')+(area ? '-'+[area.x,area.y,area.width,area.height].join('-') : '');
  download(result.digest.slice(0,12)+part,payload,html?'html':'json');
  node<HTMLDialogElement>('more').close();
  announce('Report prepared for download.');
}

function render(item: Inspection,restore=false) {
  historyResult=undefined;
  current=item;
  const {result:r}=item;
  if (restore) selectMedia(item,r.format);
  header(item,r);
  panel.innerHTML=renderReport(r,item.selected,item.elapsed,!!item.origin,!!item.simulation);
  if (item.parent) {
    const back = document.createElement('button');
    back.className='text-action';
    back.innerHTML=icon('back')+(item.parent.result.kind==='video'?'Back to video':'Back to full photo');
    back.onclick=()=>render(item.parent!,true);
    panel.prepend(back);
  }
  highlightSelected(item);
  if (r.kind==='video') {
    timelineBox.hidden=false;
    timelineBox.innerHTML=timeline(r,item.thumbnails,item.selected);
    const move = () => { if (current===item && !player.hidden) jump(r.frames[item.selected]!.time); };
    if (player.readyState>=1) move();
    else player.addEventListener('loadedmetadata',move,{once:true});
    for (const b of timelineBox.querySelectorAll<HTMLButtonElement>('[data-frame]')) {
      b.onclick = () => selectFrame(item,Number(b.dataset.frame));
    }
    const nextSignal=document.getElementById('nextSignal');
    if (nextSignal) nextSignal.onclick=()=>{
      const hits = [...timelineBox.querySelectorAll<HTMLButtonElement>('[data-hit]')];
      const next = hits.find(b => Number(b.dataset.frame)>item.selected) ?? hits[0]!;
      next.click();
      next.focus({preventScroll:true});
      next.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    node('still').onclick=()=>void inspectCurrent(item);
    player.onplay=()=>{
      highlight();
      for(const button of panel.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed','false');
    };
  } else if (!r.region && !item.origin) {
    regionEditor(r,region=>void run(item,r.mode==='lite'?'lite':'standard',region,item));
  }
  bindEvidence(item);
  const rerun=document.getElementById('rerun');
  if (rerun) rerun.onclick=()=>void run(item,r.mode,r.kind==='image'?r.region:undefined,item.parent);
  const copyCheck=document.getElementById('copyCheck');
  if (copyCheck) {
    copyCheck.innerHTML='<button class="text-action" id="compare">'+icon('flip')+' Compare a copy</button>';
    node('compare').onclick=()=>{second.value='';second.click();};
    if (!item.simulation && item.elapsed!==null) {
      copyCheck.insertAdjacentHTML('beforeend','<button class="text-action" id="simulateSave">Simulate a JPEG save '+icon('right')+'</button>');
      node('simulateSave').onclick=()=>void comparison.compare(item,'simulate');
    }
    if (comparison.related(item)) {
      copyCheck.insertAdjacentHTML('beforeend','<button class="text-action" id="pairAgain">View comparison '+icon('right')+'</button>');
      node('pairAgain').onclick=()=>comparison.show();
    } else if(item.elapsed===null && item.sample?.url==='eagle.png') {
      copyCheck.insertAdjacentHTML('beforeend','<button class="text-action" id="pairDemo">Try JPEG copy '+icon('right')+'</button>');
      node('pairDemo').onclick=()=>void comparison.compare(item,copyExample);
    }
  }
  const extend=document.getElementById('extend');
  if (extend) extend.onclick=()=>void run(item,r.mode==='lite'?'standard':'extended',r.kind==='image'?r.region:undefined,item.parent);
  node('outcome').focus({preventScroll:true});
  announce(node('outcome').textContent!);
}

function displayHistory(item:{file:File;report:HistoryCheck}) {
  current=undefined;
  historyResult=item;
  comparison.reset();
  selectMedia({file:item.file},item.report.format);
  announce(renderHistory(item.report));
  node('fullCheck').onclick=()=>{
    standardMode.checked=true;
    updateMode();
    void run({file:item.file});
  };
}

function restore(previous:Inspection|undefined,focus=false) {
  if (previous) render(previous,true);
  else if (historyResult) displayHistory(historyResult);
  else reset(focus);
}

async function checkHistory(file:File) {
  const job=begin();
  let started=false;
  const previous=current;
  try {
    const media=await validate(file);
    job.signal.throwIfAborted();
    if (media.format==='video/webm') {
      throw Error('WebM supports frame checks only. Select Standard or Extended and try again.');
    }
    clearAddress();
    selectMedia({file},media.format);
    started=true;
    panel.innerHTML='<div class="progress"><h1 id="pending" tabindex="-1">Checking the signature…</h1>'+
      '<p>Reading embedded Content Credentials. Your file stays here.</p>'+
      '<progress aria-label="Checking signed history"></progress>'+
      '<button class="button secondary" id="cancel">Cancel</button></div>';
    node('pending').focus({preventScroll:true});
    node('cancel').onclick=()=>{
      job.abort();
      controller=undefined;
      restore(previous,true);
    };
    const report=await signedHistory(file,job.signal);
    job.signal.throwIfAborted();
    displayHistory({file,report});
  } catch(e) {
    if (job.signal.aborted) return;
    restore(previous);
    problem(e instanceof Error?e.message:'Could not read signed history.',
      started ? ()=>void checkHistory(file) : undefined);
  } finally {
    if(controller===job) controller=undefined;
  }
}

function updateMode() {
  const quick=quickMode.checked;
  node('methodName').textContent=quick?'Quick':historyMode.checked?'History only':liteMode.checked?'Lite':extendedMode.checked?'Extended':'Standard';
  node('photoLimit').textContent=quick?'20 MiB · 13 MP':'20 MiB · 32 MP';
  node('videoLimit').textContent=quick?'150 MiB · 1080p':'150 MiB · 10 min';
  if (quick) {
    node('modeHint').textContent='Metadata, texture and movement. No extra download.';
    node('loadSize').textContent='Runs on your device';
    return;
  }
  const [size,hint] = liteMode.checked
    ? ['69 MB','One model checks three photo regions or up to six video frames. Uses less memory.']
    : historyMode.checked
      ? ['10 MB','Look for a signed record. Skips pixel analysis. WebM requires a frame check.']
      : extendedMode.checked
        ? ['297 MB photo · 116 MB video','Three models for photos. Two models check up to 12 video frames.']
        : ['116 MB','Two models check a photo or up to six video frames.'];
  node('modeHint').textContent = hint;
  node('loadSize').textContent = isWeb ? 'First download · ' + size : 'Works offline';
}

async function runQuick(file: File) {
  const job=begin();
  let started=false;
  try {
    const media=await validate(file);
    job.signal.throwIfAborted();
    // Avoid decoding a full-size preview before enforcing the Quick memory budget.
    if (!media.video && media.width * media.height > 13_000_000) {
      throw Error('Quick supports photos up to 13 megapixels. Choose Standard for a larger original, up to 32 megapixels.');
    }
    clearAddress();
    current=undefined;
    historyResult=undefined;
    comparison.reset();
    selectMedia({file},media.format);
    started=true;
    panel.innerHTML='<div class="progress"><h1 id="pending" tabindex="-1">Quick check</h1>'+
      '<p id="step" role="status">Reading metadata…</p><button class="button secondary" id="cancel">Cancel</button></div>';
    node('cancel').onclick=()=>reset(true);
    node('pending').focus({preventScroll:true});
    await quickCheck(file,media,job.signal,()=>void run({file}));
    // Keep this controller until Clear or a new file cancels pending signature verification.
  } catch(e) {
    if (job.signal.aborted) return;
    if(started) reset();
    problem(e instanceof Error?e.message:'Cannot check this file.');
  }
}

async function run(selection:Selection,mode:Mode='standard',region?:Rect,parent?:Inspection) {
  const job=begin();
  const {file,sample,origin,simulation}=selection;
  const previous = current;
  let changed=false;
  try {
    const media=await validate(file);
    job.signal.throwIfAborted();
    clearAddress();
    selectMedia(selection,media.format);
    changed=true;
    panel.innerHTML=`<div class="progress">
      <h1 id="pending" tabindex="-1">Checking ${media.video?'video':region?'area':'photo'}…</h1>
      <p id="step" aria-live="polite">Opening file</p>
      <progress id="progress" aria-label="Analysis progress" max="1" value="0"></progress>
      <p>${isWeb&&mode==='lite'?'One model, up to 69 MB on first use. Your file stays here.':isWeb&&mode==='extended'&&!media.video?'Up to 297 MB on first use, including the 181 MB third model. Your photo stays here.':isWeb?'A first check can download 116 MB. Your file stays here.':'The analysis runs on this device. You can cancel at any time.'}</p>
      <button id="cancel" class="button secondary">Cancel</button></div>`;
    node('pending').focus({preventScroll:true});
    if (region&&!media.video) highlight({x:region.x/media.width,y:region.y/media.height,width:region.width/media.width,height:region.height/media.height});
    node('cancel').onclick = () => {
      job.abort();
      controller=undefined;
      restore(previous,true);
    };
    const start=performance.now();
    let thumbnails:string[]=[];
    const check=mode==='lite' && !region && !origin && !simulation ? analyzeLite : analyze;
    const result=await check(file,{
      mode,region,signal:job.signal,update:(text,f)=>{if (!job.signal.aborted) progress(text,f);},
      preview:t=>{thumbnails=t;}
    });
    job.signal.throwIfAborted();
    if (!('kind' in result)) {
      displayHistory({file,report:result});
      return;
    }
    const elapsed=performance.now()-start;
    if (!parent) comparison.reset();
    render({file,sample,origin,simulation,result,elapsed,thumbnails,parent,selected:result.kind==='video'?firstFrame(result):0});
  } catch (e) {
    if (job.signal.aborted) return;
    restore(previous);
    problem(e instanceof Error ? e.message:'The file could not be checked.',changed?()=>void run(selection,mode,region,parent):undefined);
  } finally {
    if (controller===job) controller=undefined;
  }
}

async function sampleRun(sample:Example=examples[index]!) {
  const job=begin();
  const button=node<HTMLButtonElement>('run');
  const label='View report '+icon('arrow');
  button.disabled=true;
  button.textContent='Opening…';
  try {
    const {file,result,thumbnails}=await readDemo(sample,job.signal);
    job.signal.throwIfAborted();
    const media=await validate(file);
    job.signal.throwIfAborted();
    comparison.reset();
    selectMedia({file,sample},media.format);
    const item={file,sample,result,elapsed:null,thumbnails,selected:result.kind==='video'?firstFrame(result):0};
    render(item);
    if (sample.url==='eagle.png' && new URLSearchParams(location.search).get('compare')==='jpeg') {
      void comparison.compare(item,copyExample);
    }
  } catch(e) {
    if (!job.signal.aborted) problem(e instanceof Error?e.message:'Could not load this example.',()=>void sampleRun(sample));
  } finally {
    if (controller===job) controller=undefined;
    if (!controller || controller===job) {
      button.disabled=false;
      button.innerHTML=label;
    }
  }
}

function files(items:File[]) {
  const json=items.filter(f=>/\.json$/i.test(f.name) || f.type==='application/json');
  if (json[0] && json.length===1 && items.length<=2) {
    matchFiles(json[0],items.find(f=>f!==json[0]));
    return;
  }
  if (items.length!==1 || !items[0]) {
    problem('Choose one photo or video at a time.');
    return;
  }
  if (quickMode.checked) void runQuick(items[0]);
  else if (historyMode.checked) void checkHistory(items[0]);
  else void run({file:items[0]},liteMode.checked ? 'lite' : extendedMode.checked ? 'extended' : 'standard');
}

async function paste() {
  const active=controller;
  const visible=current;
  const priorHistory=historyResult;
  if (!navigator.clipboard?.read) {problem('Paste an image directly with Ctrl+V or Command+V, or choose a file.');return;}
  try {
    const entries=await navigator.clipboard.read();
    if (active!==controller || visible!==current || priorHistory!==historyResult) return;
    for (const entry of entries) {
      const format=entry.types.find(t=>['image/jpeg','image/png','image/webp'].includes(t));
      if (format) {
        const content=await entry.getType(format);
        if (active!==controller || visible!==current || priorHistory!==historyResult) return;
        files([new File([content],'Pasted image',{type:format})]);
        return;
      }
    }
    problem('Copy an image first, or choose a file.');
  } catch {problem('Clipboard access is unavailable. Paste directly with Ctrl+V or Command+V.');}
}

function events() {
  node('home').onclick=e=>{if (!e.metaKey&&!e.ctrlKey){e.preventDefault();index=0;reset(true);}};
  node('run').onclick=()=>void sampleRun();
  second.onchange=()=>{
    const file=second.files?.[0];
    second.value='';
    if(current && file && !controller) void comparison.compare(current,file);
  };
  document.addEventListener('click',e=>{
    const el=e.target as Element;
    const save=el.closest<HTMLButtonElement>('[data-save]');
    if (save && current) exportReport(current,save.dataset.save==='html');
    else if (el.closest('[data-choose]')) input.click();
    else if (el.closest('[data-paste]')) void paste();
    else if (el.closest('[data-reset]')) reset(true);
  });
  input.onchange=()=>{
    const list=Array.from(input.files??[]);
    input.value='';
    if (list.length) files(list);
  };
  document.addEventListener('paste',e=>{
    if (!document.querySelector('dialog[open]') && e.clipboardData?.files.length) {
      e.preventDefault();
      files(Array.from(e.clipboardData.files));
    }
  });
  const drop=node('drop');
  let depth=0;
  const hasFiles=(e:DragEvent)=>e.dataTransfer?.types.includes('Files');
  document.addEventListener('dragenter',e=>{
    if (hasFiles(e)) { e.preventDefault();depth++;drop.hidden=false; }
  });
  document.addEventListener('dragover',e=>{if (hasFiles(e)) e.preventDefault();});
  document.addEventListener('dragleave',()=>{depth=Math.max(0,depth-1); if(!depth) drop.hidden=true;});
  document.addEventListener('drop',e=>{
    e.preventDefault();depth=0;drop.hidden=true;
    if (!document.querySelector('dialog[open]') && e.dataTransfer?.files.length) files([...e.dataTransfer.files]);
  });
}
appearance();
const matchFiles=setupMatcher();
setupDialogs();
prepareViewer(i=>{index=i;reset();});
for (const mode of [quickMode,liteMode,standardMode,extendedMode,historyMode]) mode.onchange=updateMode;
updateMode();
setupGuide(example=>{
  const i=examples.indexOf(example);
  index=i===-1?examples.findIndex(e=>e.url==='eagle.png'):i;
  void sampleRun(example);
});
const initial=new URLSearchParams(location.search).get('example');
const direct=examples.findIndex(e=>e.url.split('.')[0]===initial);
if (direct!==-1) index=direct;
previewExample(index);
events();
if (direct!==-1) void sampleRun();
else if (new URLSearchParams(location.search).get('match')==='report') {
  document.querySelector<HTMLButtonElement>('[data-match]')?.click();
  clearAddress();
}
