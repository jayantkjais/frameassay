import evaluation from '../public/evaluation.json';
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

function evaluationChart() {
  const buttons=Array.from(node('testGroups').querySelectorAll('button'));
  const filter=node<HTMLInputElement>('includePossible');
  let selected=0;
  function draw() {
    const [positive,negative]=evaluation.rows.slice(2*selected,2*selected+2);
    if (!positive || !negative) return;
    const include=filter.checked;
    for (const [i,button] of buttons.entries()) button.setAttribute('aria-pressed',String(i===selected));
    const mark=(row:Row,prefix:string,label:string) => {
      const {flags,ratio}=outcomeGroups(row,include);
      node(prefix+'Label').textContent=label;
      node(prefix+'Total').textContent=flags+' of '+row.n;
      node(prefix+'Band').style.setProperty('--amount',String(ratio));
      node(prefix+'Rest').textContent=row.uncertain+' inconclusive · '+row.low+' low signal'+
        (!include?' · '+row.possible+' possible':'');
    };
    mark(positive,'ai',selected?'AI clips flagged':'AI images flagged');
    mark(negative,'camera',selected?'Recorded clips flagged':'Reference photos flagged');
    const count=outcomeGroups(negative,include).flags;
    node('meaning').textContent=(count===0?'No false alarms':count===1?'One false alarm':count+' false alarms')+
      ' in this sample. '+(selected===1?'With only 40 recorded clips, the estimate is especially uncertain.':
        'A flag calls for a closer look at the original file.');
    node('definition').textContent=include?'Signed AI, strong and possible signals count as flags.':'Only signed AI and strong signals count as flags.';
  }
  filter.onchange=draw;
  buttons.forEach((b,i)=>b.onclick=()=>{selected=i; draw();});
  draw();
}

export function setupGuide(view:(example:Example)=>void) {
  examplesCase(view);
  evaluationChart();
}
