import { analyze } from './analyze.ts';
import { setupDialogs } from './about.ts';
import { validate } from './files.ts';
import { firstFrame, frameMarkup, renderReport, timeline, exportData, scope } from './report.ts';
import type { Origin } from './report.ts';
import { printable } from './paper.ts';
import { regionEditor } from './region.ts';
import { announce, bytes, duration, escapeText, examples, icon, node } from './ui.ts';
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
}
interface Inspection extends Selection {
  result:Result;
  elapsed:number;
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
let retry: (()=>void) | undefined;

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
  const job = new AbortController();
  controller = job;
  status.hidden = true;
  retry = undefined;
  return job;
}

function reset(focus=false) {
  controller?.abort();
  controller=undefined;
  current=undefined;
  retry=undefined;
  revoke();
  work.classList.remove('reviewing');
  panel.hidden=info.hidden=timelineBox.hidden=areaBox.hidden=status.hidden=true;
  node('intro').hidden=node('examples').hidden=false;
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
  node('dismiss').onclick = () => {status.hidden=true;retry=undefined;};
  status.focus();
}

function selectMedia(selection:Selection,format:string) {
  revoke();
  blobURL = URL.createObjectURL(selection.file.slice(0,selection.file.size,format));
  showMedia(blobURL,format.startsWith('video/'));
  node('intro').hidden=node('examples').hidden=true;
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
  await run({file:new File([image],'frame.png',{type:'image/png'}),origin:{time,videoSha256:item.result.digest}},'standard',undefined,item);
}

function exportReport(item:Inspection, html:boolean) {
  const {result,elapsed,origin}=item;
  const payload=html ? printable(result,origin) : JSON.stringify(exportData(result,elapsed,origin),null,2)+'\n';
  const contentType=html?'text/html;charset=utf-8':'application/json';
  const url=URL.createObjectURL(new Blob([payload],{type:contentType}));
  const link=document.createElement('a');
  const area=result.kind==='image' ? result.region : undefined;
  const part=area ? '-'+[area.x,area.y,area.width].join('-') : '';
  link.href=url;
  link.download='frameassay-'+result.digest.slice(0,12)+part+(html?'.html':'.json');
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
  node<HTMLDialogElement>('more').close();
  announce('Report prepared for download.');
}

function render(item: Inspection,restore=false) {
  current=item;
  const {result:r}=item;
  if (restore) selectMedia(item,r.format);
  header(item,r);
  panel.innerHTML=renderReport(r,item.selected,item.elapsed,!!item.origin);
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
    const move = () => { if (current===item) jump(r.frames[item.selected]!.time); };
    if (player.readyState>=1) move(); else player.addEventListener('loadedmetadata',move,{once:true});
    for (const b of timelineBox.querySelectorAll<HTMLButtonElement>('[data-frame]')) {
      b.onclick = () => selectFrame(item,Number(b.dataset.frame));
    }
    node('still').onclick=()=>void inspectCurrent(item);
    player.onplay=()=>highlight();
  } else if (!r.region && !item.origin) {
    regionEditor(r,region=>void run(item,'standard',region,item));
  }
  bindEvidence(item);
  const extend=document.getElementById('extend');
  if (extend) extend.onclick=()=>void run(item,'extended',r.kind==='image'?r.region:undefined,item.parent);
  node('outcome').focus({preventScroll:true});
  announce(node('outcome').textContent!);
}

async function run(selection:Selection,mode:Mode='standard',region?:Rect,parent?:Inspection) {
  const job=begin();
  const {file,sample,origin}=selection;
  const previous = current;
  let changed=false;
  try {
    const media=await validate(file);
    job.signal.throwIfAborted();
    selectMedia(selection,media.format);
    changed=true;
    panel.innerHTML=`<div class="progress">
      <h1 id="pending" tabindex="-1">Checking ${media.video?'video':region?'area':'photo'}…</h1>
      <p id="step" aria-live="polite">Opening file</p>
      <progress id="progress" aria-label="Analysis progress" max="1" value="0"></progress>
      <p>${mode==='extended'&&!media.video?'Adding Smaug can take a minute, especially on a phone.':'The analysis runs on this device. You can cancel at any time.'}</p>
      <button id="cancel" class="button secondary">Cancel</button></div>`;
    node('pending').focus({preventScroll:true});
    if (region&&!media.video) highlight({x:region.x/media.width,y:region.y/media.height,width:region.width/media.width,height:region.height/media.height});
    node('cancel').onclick = () => {
      job.abort();
      controller=undefined;
      if (previous) render(previous,true); else reset(true);
    };
    const start=performance.now();
    let thumbnails:string[]=[];
    const result=await analyze(file,{
      mode,region,signal:job.signal,update:(text,f)=>{if (!job.signal.aborted) progress(text,f);},
      preview:t=>{thumbnails=t;}
    });
    job.signal.throwIfAborted();
    const elapsed=performance.now()-start;
    if (info.isConnected) render({file,sample,origin,result,elapsed,thumbnails,parent,selected:result.kind==='video'?firstFrame(result.frames):0});
  } catch (e) {
    if (job.signal.aborted) return;
    if (previous) render(previous,true); else reset();
    problem(e instanceof Error ? e.message:'The file could not be checked.',changed?()=>void run(selection,mode,region,parent):undefined);
  } finally {
    if (controller===job) controller=undefined;
  }
}

async function sampleRun() {
  const job=begin();
  const sample=examples[index]!;
  const button=node<HTMLButtonElement>('run');
  button.disabled=true;
  try {
    const response=await fetch('./examples/'+sample.url,{signal:job.signal});
    if (!response.ok) throw new Error('This example is missing from the installation.');
    const blob=await response.blob();
    job.signal.throwIfAborted();
    void run({file:new File([blob],sample.url,{type:blob.type}),sample});
  } catch(e) {
    if (!job.signal.aborted) problem(e instanceof Error?e.message:'Could not load the example.',sampleRun);
  } finally {
    if (controller===job) controller=undefined;
    button.disabled=false;
  }
}

function files(items:File[]) {
  if (items.length!==1 || !items[0]) {
    problem('Choose one photo or video at a time.');
    return;
  }
  void run({file:items[0]});
}

async function paste() {
  if (!navigator.clipboard?.read) {problem('Paste an image directly with Ctrl+V or Command+V, or choose a file.');return;}
  try {
    const entries=await navigator.clipboard.read();
    for (const entry of entries) {
      const format=entry.types.find(t=>['image/jpeg','image/png','image/webp'].includes(t));
      if (format) {
        files([new File([await entry.getType(format)],'Pasted image',{type:format})]);
        return;
      }
    }
    problem('Copy an image first, or choose a file.');
  } catch {problem('Clipboard access is unavailable. Paste directly with Ctrl+V or Command+V.');}
}

function events() {
  node('home').onclick=e=>{if (!e.metaKey&&!e.ctrlKey){e.preventDefault();index=0;reset(true);}};
  node('run').onclick=sampleRun;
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
setupDialogs();
prepareViewer(i=>{index=i;reset();});
previewExample(index);
events();
