import { additionalSignal } from '../experiments/trace/score.mjs';
import readouts from '../experiments/trace/combined.json';
import { standardComparison } from './crosscheck.ts';
import type { Simulation } from './jpeg.ts';
import models from '../models.lock.json';
import trust from '../public/trust.json';
import { band, decide, frameMode, persistentFrames, modelIDs, pixelDecision, ruleVersion } from './policy.ts';
import type { Clip, Credential, DecisionKind, Frame, Measurement, PixelReport, Rect, Result } from './types.ts';
import { duration, escapeText, icon } from './ui.ts';

const title = (m:Measurement) => models.find(item => item.id === m.id)!.name;
const tone = (kind:DecisionKind) => ['strong','possible','signed-ai','signed-edit'].includes(kind) ? 'warm'
  : ['weak','signed-camera'].includes(kind) ? 'cool' : 'neutral';
const names:Record<DecisionKind,string> = {
  'signed-ai':'Signed AI creation','signed-edit':'Signed AI edit','signed-camera':'Signed capture',
  'strong':'Strong','possible':'Possible','weak':'Low','mixed':'Mixed','unknown':'Limited'
};

export function scope(m:Measurement, r: Result): Rect {
  const b = m.window;
  if (r.kind === 'video' || !r.region) return b;
  const part = r.region;
  return {x:(part.x+b.x*part.width)/r.width, y:(part.y+b.y*part.height)/r.height,
    width:b.width*part.width/r.width,height:b.height*part.height/r.height};
}

export function credentialText(c:Credential): [string,string] {
  switch (c.status) {
    case 'trusted': {
      const record = {
        generated:'AI generation',edited:'AI editing or compositing',camera:'digital camera capture',
        unspecified:'no recognized creation method'
      }[c.action];
      return ['Verified', 'The active record indicates '+record+'.'+
        (c.signer ? ' Certificate issuer: '+escapeText(c.signer)+'.':'')+
        (c.software ? ' Recorded software: '+escapeText(c.software)+'.':'')+
        ' This check uses a local trust list without live revocation queries.'];
    }
    case 'missing':return ['None found','There is no readable embedded C2PA record. Sharing or saving an image can remove it. This tells us nothing definite about its origin.'];
    case 'invalid':return ['Failed validation','A signed record exists, but validation failed. Possible causes include an expired certificate or changed content. Its claims do not count toward the result.'];
    case 'untrusted':return ['Unverified issuer','The record did not establish trust with the included issuer lists. It cannot establish the source here.'];
    default:return ['Unavailable','The format or record could not be checked locally. No signer claim was used.'];
  }
}

export function details(label:string,value:string,body:string,id:string,show=false) {
  return `<details id="${id}" ${show?'open':''}>
    <summary><span>${label}</span><span class="value">${value}</span>${icon('plus')}</summary>
    <div class="explain">${body}</div></details>`;
}

function scoreText(score:number) {
  if (score >= 0.999) return '&gt;99.9';
  if (score < 0.001) return '&lt;0.1';
  return (score*100).toFixed(1);
}

function cell(m:Measurement, score:number) {
  return `<td><span class="score ${band(score,m.id)}" style="--score:${score*100}%">${scoreText(score)}</span></td>`;
}

function scoreRows(measurements: Measurement[],offset=0) {
  return measurements.map((m,i)=>`<tr>
    <th scope="row"><button class="see" data-view="${i+offset}" aria-pressed="false" title="Show input area">${icon('expand')}${'label' in m ? escapeText(String(m.label)) : title(m)}</button></th>
    ${cell(m,m.primary)}${cell(m,m.resaved)}</tr>`).join('');
}

function readings(pixels: PixelReport, result:Result, time?:number) {
  const {measurements,views,limitations,failed} = pixels;
  const frame = time === undefined ? '' : ' at '+duration(time);
  const assessment = pixelDecision(pixels,result.kind === 'video' ? frameMode(result.mode) : result.mode);
  const table = measurements.length ? `<table class="readings">
    <caption>Model scores${frame}, from 0 to 100</caption>
    <thead><tr><th scope="col">View input</th><th scope="col">Original</th><th scope="col">JPEG</th></tr></thead>
    <tbody>${scoreRows(measurements)}</tbody>
    ${views.length ? '<tbody><tr><th class="side" colspan="3">Community Forensics · side views</th></tr>'+scoreRows(views,measurements.length)+'</tbody>':''}
  </table><p>Higher scores show a stronger response to AI patterns. These numbers are not probabilities. Select a name to see the area tested.</p>` : '';
  const issues = failed.length ? '<p class="warning">Unavailable model: '+failed.map(id=>models.find(m=>m.id===id)!.name).join(', ')+'. No overall pixel decision.</p>' : '';
  const body = (result.kind === 'video' || decide(result).kind.startsWith('signed-')) ? '<p><strong>'+assessment.title+'.</strong> '+assessment.detail+'</p>' : '';
  return details('Pixel signals'+frame,names[assessment.kind], body+issues+table+
    (limitations.length && !body ? '<p>'+escapeText(limitations.join(' '))+'</p>' : '')+
    '<button class="text-action" data-info="pixels">How to read scores '+icon('right')+'</button>','scores',true);
}

export function frameMarkup(r: Result, i: number) {
  const selected = r.kind === 'video' ? r.frames[i]! : r;
  const tests = readings(selected,r,'time' in selected ? selected.time : undefined);
  const noMark = !selected.sparkle;
  let message = noMark
    ? 'The shape check found no matching bright four-point mark near the lower right. This cannot rule out generation.'
    : 'A light four-point shape appears near the lower right. A sparkle can be a logo or ordinary detail. It does not identify a generator.';
  let status = noMark ? 'No match' : 'Possible mark';
  if (Math.min('time' in selected ? selected.width : r.width,'time' in selected ? selected.height : r.height) < 300) {
    status='Skipped';
    message='The shorter side is too small to check for a corner mark.';
  }
  const mark = details('Visible mark',status,'<p>'+message+'</p>'+
    (noMark ? '' : '<button data-view="mark" class="text-action" aria-pressed="false">Show location '+icon('expand')+'</button>')+
    '<button data-info="providers" class="text-action">Check with a provider '+icon('diag')+'</button>','mark');
  return tests+(r.kind==='image' && r.region ? '' : mark);
}

export function timeline(clip:Clip,thumbs:string[],selected:number) {
  const mode=frameMode(clip.mode);
  const recurring = decide(clip).kind==='possible' ? persistentFrames(clip) : [];
  const hits = clip.frames.map(frame=>frame.repeatOf===undefined &&
    (recurring.includes(frame) || ['possible','strong'].includes(pixelDecision(frame,mode).kind)));
  const signals = hits.filter(Boolean).length;
  const count = clip.frames.filter(f=>f.repeatOf===undefined).length;
  return `<div class="row"><h3>Sampled frames</h3><small>${count} distinct · ${clip.probes} moments checked</small></div>
    <div class="frames" role="group" aria-label="Jump to sampled frame">
    ${clip.frames.map((frame,i)=>{
      const d = pixelDecision(frame,mode);
      const repeat = frame.repeatOf !== undefined;
      const label = repeat ? 'Repeat' : recurring.includes(frame) && d.kind==='mixed' ? 'Recurring' : names[d.kind];
      return `<button aria-pressed="${i===selected}" data-frame="${i}" ${hits[i]?'data-hit':''} class="${repeat?'neutral':tone(d.kind)}">
        <img src="${escapeText(thumbs[i]??'')}" alt=""><span>${duration(frame.time)}</span><small>${label}</small></button>`;
    }).join('')}</div>
    <div class="frame-review">
      <p>${signals} of ${count} distinct frames ${recurring.length?'contributed a signal across time':'showed a possible or strong signal'}. Similar frames count once.</p>
      ${signals ? '<button type="button" class="text-action" id="nextSignal">'+(signals===1?'View signal':'Next signal')+icon('right')+'</button>' : ''}
    </div>
    <button class="text-action" id="still">Inspect current video frame ${icon('crop')}</button>`;
}

export function comparisonNote(result: Result) {
  const standard = standardComparison(result);
  if (!standard) return '';
  return '<p class="finding"><strong>Standard gave a different result.</strong> ' +
    'The first two models gave “' + escapeText(standard.title) +
    '”. Extended includes a third opinion on the same photo. Check the model scores below.</p>';
}

export function renderReport(result: Result, selected:number, elapsed:number|null, derived=false, simulated=false) {
  const d = decide(result);
  const [state,body]=credentialText(result.credential);
  const signed = d.kind.startsWith('signed-');
  const media = result.kind==='video' ? 'Video' : result.region ? 'Region' : derived ? 'Extracted frame' : simulated ? 'Simulated JPEG' : 'Photo';
  const credential = derived || (result.kind==='image' && result.region) ? '' :
    details('Content Credentials',state,'<p>'+body+'</p>'+
      (result.credential.codes?.length ? '<code>'+result.credential.codes.map(escapeText).join('<br>')+'</code>':'')+
      '<button class="text-action" data-info="credentials">About signed records '+icon('right')+'</button>','signed',signed);
  const scopeLabel = result.kind==='video' ? 'Sampled frames' : result.region ? 'Selected area' : 'Pixel check';
  const evidence = signed ? 'Verified signature' : scopeLabel;
  const source = signed && result.credential.signer ? '<span class="source">'+escapeText(result.credential.signer)+'</span>' : '';
  return `<div class="outcome ${tone(d.kind)}">
      <div class="row"><p>${elapsed===null ? "Recorded example · Standard" : media+" · "+result.mode+" · "+(elapsed/1000).toFixed(1)+"s"}</p><button class="text-action" data-reset>${icon('close')} Clear</button></div>
      <h1 tabindex="-1" id="outcome">${escapeText(d.title)}</h1>
      <div class="basis">${icon(signed?'proof':result.kind==='video'?'film':'pixels')}<span>${evidence}</span>${source}</div>
      <p class="finding">${d.detail}</p>
      ${signed ? '' : '<p class="finding">Model estimates can be wrong. A flag cannot prove AI use, and a low score cannot verify authenticity.</p>'}
      ${elapsed !== null && additionalSignal(result,d.kind,readouts[result.kind])
        ? details('Experimental second opinion','Review suggested',
          '<p>A research model found a pattern across the same readings. This is not independent evidence. It also flagged real photos in testing. Check the original source before drawing conclusions.</p><a href="./trace-results.txt">Review the test results</a>','review',false) : ''}
      ${comparisonNote(result)}
      ${elapsed===null ? '<button class="text-action fresh" id="rerun">'+icon('flip')+' Run on this device</button>' :
        (result.kind==='image' ? result.failed.length>0 : result.frames.some(frame=>frame.failed.length>0))
          ? '<button class="text-action fresh" id="rerun">'+icon('flip')+' Retry incomplete checks</button>' : ''}
    </div>
    ${credential}
    <div id="readings">${frameMarkup(result,selected)}</div>
    ${result.kind==='image'&&!result.region&&!derived ? '<div id="copyCheck"></div>' : ''}
    <div class="actions">
      <button class="button primary" data-choose>${icon('up')} New file</button>
      <button class="button secondary" id="export" data-info="save">${icon('down')} Save report</button>
    </div>
    ${result.mode==='lite' ? '<button class="text-action more-check" id="extend">'+icon('plus')+' Check with Standard</button>' : ''}
    ${result.mode==='standard' ? '<button class="text-action more-check" id="extend">'+icon('plus')+(result.kind==='video'?'Check up to 12 frames':'Third model check · 181 MB')+'</button>' : ''}
    <p class="caution">Use this as a lead. Verify the source before making a decision about a person. <button data-info="limits">See limits</button></p>`;
}

export function firstFrame(clip:Clip) {
  const {frames,mode} = clip;
  // A recurring pattern may consist entirely of individually mixed frames.
  // Start on a marked moment so the evidence is visible on narrow screens.
  const recurring = decide(clip).kind==='possible' ? persistentFrames(clip) : [];
  const priority = ['strong','possible','mixed','weak','unknown'];
  const rank = (f:Frame) => {
    if (f.repeatOf!==undefined) return 9;
    const kind = pixelDecision(f,frameMode(mode)).kind;
    return kind==='mixed' && recurring.includes(f) ? 1 : priority.indexOf(kind);
  };
  return frames.reduce((best,f,i)=>rank(f) < rank(frames[best]!) ? i : best,0);
}

export type Origin = {videoSha256:string; time:number};
export function exportData(result:Result, elapsed:number|null, origin?:Origin, simulation?:Simulation) {
  const evidenceMode = result.kind === 'video' ? frameMode(result.mode) : result.mode;
  const {kind,...report} = result;
  return {
    schema:'frameassay/v1', policy:ruleVersion, kind,
    source:simulation?'simulated-jpeg':elapsed===null?'recorded-example':'on-device', simulation,
    elapsedMs:elapsed===null?null:Math.round(elapsed), extractedFrom:origin,
    decision:decide(result),standardComparison:standardComparison(result),
    modelVersions:models.filter(m=>modelIDs(evidenceMode).includes(m.id as Measurement['id'])),
    trustLists:trust, remoteLookups:false,
    method:{
      scores:'Model estimates can be wrong. 0–1 model outputs. Not probabilities of authorship. Windows are relative to the inspected image or region.',
      comparison:'Browser JPEG at quality 0.75. Long edge capped at 2048 px.',
      video:kind==='video'?'Time intervals, up to three probes each. Frames capped at 1280 px. No audio or motion classification.':undefined,
      limitations:'Cannot establish authenticity, identify arbitrary generators or exclude small edits. The report itself is unsigned.'
    },
    pixels:result.kind==='video' ? result.frames.map(f=>pixelDecision(f,evidenceMode)) : pixelDecision(result,result.mode),
    report
  };
}
