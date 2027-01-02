import { dimensions } from './differences.ts';
import { sha256 } from './files.ts';
import { pixelDecision } from './policy.ts';
import type { Still } from './types.ts';

type Image = Pick<Still,'format'|'width'|'height'|'digest'>;
type Input = {file:File;result:Image};
type Direction = {from:'A'|'B';to:'A'|'B'};
type Attempt = Direction & {setting:number};
export type ExportCheck = {
  attempts:Attempt[];
  match?:Attempt & {bytes:number};
};

const settings=[75,80,85,90,92,95];
// Keep the temporary canvas at or below the size of a typical 12 MP photo.
const maxOutputPixels=12_600_000;

export function exportDirections(a:Image,b:Image):Direction[] {
  if (a.digest===b.digest || !dimensions(a.width,a.height,b.width,b.height).aligned) return [];
  const canTry=(source:Image,target:Image)=>target.format==='image/jpeg' &&
    target.width<=source.width && target.height<=source.height &&
    target.width*target.height<=maxOutputPixels;
  const pairs:Direction[]=[];
  if (canTry(a,b)) pairs.push({from:'A',to:'B'});
  if (canTry(b,a)) pairs.push({from:'B',to:'A'});
  return pairs;
}

export const exportMethod='This browser drew the source on white at the other file’s dimensions and compared temporary JPEG exports with the entire target file. Settings refer to the requested browser quality on a scale of 0–100.';
export const exportLimit='A match shows a possible conversion. It cannot prove how the file was made or transfer a signature.';
export function explainExport({match,attempts}:ExportCheck):[string,string] {
  if (match) {
    return ['All '+match.bytes.toLocaleString('en-US')+' bytes matched',
      'Saving '+match.from+' as a JPEG at quality '+match.setting+' here reproduced '+match.to+' exactly. '+exportLimit];
  }
  return ['No exact match',
    'None of the '+attempts.length+' exports matched every byte. A different encoder, setting or metadata can change the bytes even if the pictures look the same.'];
}

export function equalBytes(a:Uint8Array,b:Uint8Array) {
  if (a.byteLength!==b.byteLength) return false;
  for(let i=0;i<a.byteLength;i++) if(a[i]!==b[i]) return false;
  return true;
}

async function checkedBytes({file,result}:Input,signal:AbortSignal) {
  signal.throwIfAborted();
  const data=await file.arrayBuffer();
  if (await sha256(data)!==result.digest) throw Error('File changed after inspection.');
  signal.throwIfAborted();
  return data;
}

async function render(source:Input,width:number,height:number,signal:AbortSignal) {
  const data=await checkedBytes(source,signal);
  const bitmap=await createImageBitmap(new Blob([data],{type:source.result.format}),{imageOrientation:'from-image'});
  try {
    signal.throwIfAborted();
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext('2d');
    if (!ctx) throw Error('Canvas unavailable.');
    ctx.fillStyle='white';
    ctx.fillRect(0,0,width,height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,width,height);
    return canvas;
  } finally { bitmap.close(); }
}

// Compare only a small, disclosed set of ordinary browser exports. A near
// match, a matching size or a matching preview never counts as a byte match.
export async function checkExport(a:Input,b:Input,signal:AbortSignal,
  progress:(done:number,total:number)=>void):Promise<ExportCheck> {
  const inputs={A:a,B:b};
  const pairs=exportDirections(a.result,b.result);
  if (!pairs.length) throw Error('No compatible JPEG.');
  const attempts:Attempt[]=[];
  for (const {from,to} of pairs) {
    const target=inputs[to];
    const expected=new Uint8Array(await checkedBytes(target,signal));
    const canvas=await render(inputs[from],target.result.width,target.result.height,signal);
    try {
      for (const setting of settings) {
        signal.throwIfAborted();
        progress(attempts.length+1,pairs.length*settings.length);
        const file=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',setting/100));
        signal.throwIfAborted();
        if (!file || file.type!=='image/jpeg') throw Error('JPEG export unavailable.');
        attempts.push({from,to,setting});
        if (file.size===expected.length && equalBytes(expected,new Uint8Array(await file.arrayBuffer()))) {
          signal.throwIfAborted();
          return {attempts,match:{from,to,setting,bytes:file.size}};
        }
      }
    } finally { canvas.width=canvas.height=0; }
  }
  signal.throwIfAborted();
  return {attempts};
}

// Produce an in-memory test input. The user receives only the inspection
// result. Bound canvas allocation on large phone and camera images.
export type Simulation={sourceSha256:string;quality:75;width:number;height:number;resized:boolean};

export function simulationSize(width:number,height:number) {
  const resized=width*height>maxOutputPixels;
  const scale=resized?2048/Math.max(width,height):1;
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale)),resized};
}

export async function simulateSave(input:Input,signal:AbortSignal):Promise<{file:File;simulation:Simulation}> {
  const {width,height,resized}=simulationSize(input.result.width,input.result.height);
  const canvas=await render(input,width,height,signal);
  try {
    signal.throwIfAborted();
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.75));
    signal.throwIfAborted();
    if (!blob || blob.type!=='image/jpeg') throw Error('This browser could not prepare a JPEG copy.');
    const file=new File([blob],'Simulated JPEG.jpg',{type:'image/jpeg'});
    return {file,simulation:{sourceSha256:input.result.digest,quality:75,width,height,resized}};
  } finally { canvas.width=canvas.height=0; }
}

// A skipped or failed check provides no evidence about the effect of a save.
export function simulationFinding(a:Still,b:Still) {
  const history=a.credential.status==='trusted' && b.credential.status==='missing'
    ? 'Only A retains its signed history' : '';
  const original=pixelDecision(a,a.mode);
  const copy=pixelDecision(b,b.mode);
  if (original.kind==='unknown' || copy.kind==='unknown') {
    const reason=original.title===copy.title ? original.title+' for both photos.' : [
      original.kind==='unknown' ? original.title+' for photo A.' : '',
      copy.kind==='unknown' ? copy.title+' for photo B.' : ''
    ].filter(Boolean).join(' ');
    return history ? history+'. '+reason : reason;
  }
  if (history) return history;
  if (original.kind==='mixed' && copy.kind==='mixed') return 'Both pixel checks were inconclusive';
  return original.kind===copy.kind ? 'The pixel finding stayed the same' : 'The pixel finding changed';
}

export function simulationNote(s:Simulation) {
  return 'FrameAssay created this temporary JPEG in your browser at quality 75'+
    (s.resized?', resized to '+s.width+' × '+s.height+' px':' at the original dimensions')+
    '. Sharing apps may produce different results.';
}
