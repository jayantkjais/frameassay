import {jump,player} from './viewer.ts';
import {classify} from '../experiments/hybrid/infer.mjs';
import {videoVector} from '../experiments/hybrid/video.mjs';
import {sampleFrame} from '../experiments/trace/features.mjs';
import photo from '../experiments/hybrid/photo.json';
import video from '../experiments/hybrid/video.json';
import {readTags} from './metadata.ts';
import {explain, type Visual} from './evidence.ts';
import {signedHistory} from './preflight.ts';
import {credentialText} from './report.ts';
import {escapeText, icon, node, announce} from './ui.ts';
import type {validate} from './files.ts';
import type {HistoryCheck} from './preflight.ts';

type Media = Awaited<ReturnType<typeof validate>>;
const labels = {flag:'Pattern flagged',review:'Weak signal',unclear:'No clear signal',skipped:'Skipped'};

async function inspect(file:File, media:Media, signal:AbortSignal, patches:HTMLCanvasElement[], step:(s:string)=>void) {
  if (media.video) {
    const values=await videoVector(file,signal,i=>step('Reading frame pair '+(i+1)+' of 4…'));
    return classify(values,video);
  }
  step('Checking three areas…');
  const bitmap=await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    const values=sampleFrame(bitmap,bitmap.width,bitmap.height).map(x=>+x.toPrecision(7));
    for(const t of [.21,.5,.79]) {
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=144;
      canvas.getContext('2d')?.drawImage(bitmap,Math.round((bitmap.width-144)*t),
        Math.round((bitmap.height-144)*(1-t)),144,144,0,0,144,144);
      patches.push(canvas);
    }
    return classify(values,photo);
  } finally {bitmap.close()}
}

export async function quickCheck(file:File,media:Media,signal:AbortSignal,startStandard:()=>void) {
  const start=performance.now();
  const patches:HTMLCanvasElement[]=[];
  const panel=node('analysis');
  const tags=await readTags(file,media.format,signal);
  signal.throwIfAborted();
  let pixels:Visual='skipped', issue='';
  try {
    pixels=await inspect(file,media,signal,patches,text=>{node('step').textContent=text});
  } catch(e) {
    signal.throwIfAborted();
    issue=e instanceof Error ? e.message : 'This browser could not read the pixels.';
  }
  signal.throwIfAborted();
  let history:HistoryCheck|undefined;
  const elapsed=Math.round(performance.now()-start);
  const scope=media.video?'Four frame pairs · texture and movement':'Three areas · texture and color';
  const fields=tags.fields.join(' · ')||'No recognized AI source tag';
  const detail=tags.tool ? fields+' · '+tags.tool : fields;
  const local=location.protocol!=='https:';
  function render() {
    const c=history?.credential;
    const [title,reason]=explain(tags,pixels,c);
    const signed=c?credentialText(c)[1]:tags.credentials?'A possible credential was found. Its signature has not been checked.':'No signature check has run.';
    const warning='Model estimates can be wrong. Neither a flag nor a low score proves how a file was made.';
    panel.innerHTML=`<div class="outcome neutral">
      <div class="row"><p>Quick check · ${elapsed<1000?elapsed+' ms':(elapsed/1000).toFixed(1)+' s'}</p>
      <button class="text-action" data-reset>${icon('close')} Clear</button></div>
      <h1 id="outcome" tabindex="-1">${escapeText(title!)}</h1>
      <p class="finding">${escapeText(reason!)}</p></div>
      <dl class="evidence">
        <div><dt>${icon('proof')} File metadata</dt><dd>${escapeText(detail)}${tags.fields.length?' · Editable':''}
        ${tags.partial?'<small>Some metadata was unsupported or outside the scan limits.</small>':''}</dd></div>
        <div><dt>${icon(media.video?'film':'pixels')} ${media.video?'Video samples':'Pixels'}</dt><dd>${labels[pixels]}<small>${escapeText(issue||scope)}</small>
        <div id="sampling"></div></dd></div>
        <div><dt>${icon('check')} Content Credentials</dt><dd>${signed}
        ${!c && media.format!=='video/webm'?'<button id="verifyRecord" class="text-action">Verify signature'+(local?'':' · 10 MB first use')+'</button>':''}</dd></div>
      </dl>
      <p class="quick-note">${warning} SynthID was not tested.</p>
      <div class="actions"><button class="button primary" data-choose>New file</button>
      <button class="button secondary" id="saveQuick">Save summary</button></div>
      <button class="text-action fresh" id="moreModels">Run Standard${local?'':' · up to 116 MB first use'} ${icon('right')}</button>`;
    const samples=node('sampling');
    if(patches.length) {
      samples.setAttribute('role','img');
      samples.setAttribute('aria-label','The three image crops used for the texture check');
      samples.append(...patches);
    } else if (media.video && pixels!=='skipped' && Number.isFinite(player.duration)) {
      for(const fraction of [.12,.38,.62,.88]){
        const at=fraction*player.duration;
        const button=document.createElement('button');
        button.textContent=at.toFixed(1)+' s';
        button.setAttribute('aria-label','View sample at '+button.textContent);
        button.onclick=()=>{
          jump(at);
          player.scrollIntoView({block:'nearest'});
          samples.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
        };
        samples.append(button);
      }
    }
    node('saveQuick').onclick=()=>{
      const lines=['FrameAssay · Quick check 0.9.0',title,reason,'','Metadata',detail,
        tags.claim==='none'?'No explicit generation declaration':'Source tag · '+tags.claim,
        tags.partial?'Metadata scan incomplete':'Supported fields only','',scope,labels[pixels],issue,
        '', 'Signature · '+(c?.status??'Unchecked'),c?.status==='trusted'?c.action:'',
        c?.status==='trusted'?[c.signer,c.software].filter(Boolean).join(' · '):'',
        'SynthID was not tested.',warning,'This text summary is unsigned and does not contain the original file.'];
      const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain'}));
      const a=document.createElement('a');
      a.download='frameassay-summary.txt';
      a.href=url;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    node('moreModels').onclick=startStandard;
    const verify=document.querySelector<HTMLButtonElement>('#verifyRecord');
    if(verify) verify.onclick=async()=>{
      verify.disabled=true;
      verify.textContent='Verifying…';
      try {
        history=await signedHistory(file,signal);
        if(!signal.aborted) render();
      } catch {
        if(signal.aborted)return;
        verify.disabled=false;
        verify.textContent='Unavailable · Retry verification';
      }
    };
    node('outcome').focus({preventScroll:true});
    announce(title!);
  }
  render();
}
