import field from '../public/field.json';
import evaluation from '../public/evaluation.json';
import validation from '../public/validation.json';
import trials from '../public/trials.json';
import { copyExample, lookup } from './demos.ts';
import { decide, pixelDecision } from './policy.ts';
import { examples, node } from './ui.ts';
import type { Example } from './ui.ts';

type Row=typeof evaluation.rows[number];
export function outcomeGroups(row:Row,includePossible:boolean) {
  const flags=row.signed+row.high+(includePossible ? row.possible : 0);
  return {flags,other:row.n-flags,ratio:flags/row.n};
}

function examplesCase(view:(example:Example)=>void) {
  const original=examples.find(e=>e.url==='eagle.png')!;
  const buttons=Array.from(node('exampleCompare').querySelectorAll('button'));
  const photo=node<HTMLImageElement>('casePhoto');
  function select(index:number) {
    const sample=index===0?original:copyExample;
    const result=lookup(sample).result;
    if (result.kind!=='image') return;
    const d=decide(result);
    const pixels=pixelDecision(result,result.mode);
    for (const [i,button] of buttons.entries()) button.setAttribute('aria-pressed',String(index===i));
    photo.src='./examples/'+sample.url;
    photo.alt=sample.alt;
    node('caseFile').textContent=index===0?'Original PNG':'JPEG copy';
    node('caseRecord').textContent=result.credential.signer ?? 'No record found';
    node('casePixels').textContent=pixels.title;
    node('caseOutcome').textContent=d.title;
    node('caseExplain').textContent=index===0
      ?'Google’s signed record says this image was generated. The pixels alone leave its origin open.'
      :'The JPEG looks almost identical, but the signed record is gone. The missing signature tells us nothing about who made the picture.';
    node('openCase').onclick=()=>view(sample);
  }
  buttons.forEach((button,i)=>button.onclick=()=>select(i));
  select(0);
}

interface Movement { raised:number; cleared:number }
type Paired = Row & { inclusive:Movement; strict:Movement };

interface Run {
  images:string;
  video?:string;
  rows:(Row | Paired)[];
}

export function benchmark(method:string):Run {
  if (method==='fresh' || method==='previous') return {
    images:'Development photos. We used these to refine the rules. Choose GPT Image 2 for the separate test.',
    video:'Each clip counts once. Chrome sampled up to six frames and native ONNX Runtime scored them on CPU.',
    rows:method==='fresh'?field.standard:field.previous
  };
  if (method==='gpt' || method==='gptBefore') return {
    images:'Separate test with 200 GPT Image 2 images and 200 COCO photos. We fixed the rules before scoring them.',
    rows:method==='gpt'?field.gpt:field.previousGPT
  };
  if (method==='dev') return {
    images:'Development set · Standard on the 250 original pictures used in the JPEG experiment.',
    video:'Development set · Standard on the earlier 76 clips.',
    rows:evaluation.rows
  };
  if (method==='lite') return {
    images:'One model checked three areas. A pixel pattern alone can only trigger a possible signal in Lite.',
    video:'One model checked up to six frames. It looked for recurring signals across both halves.',
    rows:validation.lite
  };
  if (method==='extended') return {
    images:'We added a third model, Smaug, to the image check.',
    video:'We sampled up to twelve frames per clip with the same two models.',
    rows:validation.extended
  };
  if (method==='jpeg75') return {
    images:'Development set · Standard on JPEG copies at quality 75, compared with the same 250 originals.',
    rows:trials.jpeg75
  };
  return {
    images:'We checked the originals with two image models and looked for signed history.',
    video:'We checked signed history and sampled up to six frames per clip with two models.',
    rows:validation.standard
  };
}

function mark(row:Row | Paired,prefix:string,label:string,include:boolean) {
  const {flags,ratio}=outcomeGroups(row,include);
  node(prefix+'Label').textContent=label;
  node(prefix+'Total').textContent=flags+' of '+row.n;
  node(prefix+'Band').style.setProperty('--amount',String(ratio));
  node(prefix+'Rest').textContent=row.uncertain+'\u00a0inconclusive · '+row.low+'\u00a0low\u00a0signal'+
    (!include?' · '+row.possible+'\u00a0possible':'');
  const change=node(prefix+'Change');
  const baseline=node(prefix+'Base');
  change.hidden=baseline.hidden=!('strict' in row);
  if ('strict' in row) {
    const {raised,cleared}=include?row.inclusive:row.strict;
    // Count crossings in both directions. Equal totals can hide different files.
    const before=flags-raised+cleared;
    baseline.style.setProperty('--amount',String(before/row.n));
    change.textContent='Standard\u00a0'+before+' · '+raised+'\u00a0added · '+cleared+'\u00a0cleared';
  } else {
    change.textContent='';
  }
}

function evaluationChart() {
  const buttons=Array.from(node('testGroups').querySelectorAll('button'));
  const filter=node<HTMLInputElement>('includePossible');
  const method=node<HTMLSelectElement>('testMethod');
  let video=false;
  function draw() {
    for (const [i,button] of buttons.entries()) button.setAttribute('aria-pressed',String(i===Number(video)));
    for (const option of method.options) {
      const run=benchmark(option.value);
      option.disabled=video && (!run.video || run.rows.length<4);
    }
    if (method.selectedOptions[0]?.disabled) method.value='fresh';
    const run=benchmark(method.value);
    const [positive,negative]=run.rows.slice(video?2:0);
    if (!positive || !negative) return;
    const include=filter.checked;
    node('testConditions').textContent=video?run.video!:run.images;
    node('definition').textContent=include?'Flags include signed AI, strong and possible signals.':'Only signed AI and strong signals count as flags.';
    mark(positive,'ai',video?'AI clips flagged':'AI images flagged',include);
    mark(negative,'camera',video?'Recorded clips flagged':'Reference photos flagged',include);
    const missed=outcomeGroups(positive,include).other;
    const count=outcomeGroups(negative,include).flags;
    const type=video?'clip':'image';
    const noun=missed===1?type:type+'s';
    node('meaning').textContent=missed+' generated '+noun+' went unflagged. '+
      (count===0?'No false alarms':count===1?'One false alarm':count+' false alarms')+
      ' in this sample.'+(video?' Only '+negative.n+' recorded clips were tested.':'');
  }
  method.onchange=filter.onchange=draw;
  buttons.forEach((button,i)=>button.onclick=()=>{video=i===1; draw();});
  draw();
}

export function setupGuide(view:(example:Example)=>void) {
  examplesCase(view);
  evaluationChart();
}
