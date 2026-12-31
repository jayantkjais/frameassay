import archive from '../public/examples/reports.json';
import { sha256 } from './files.ts';
import { decide, ruleVersion } from './policy.ts';
import type { Result } from './types.ts';
import type { Example } from './ui.ts';

interface Recorded {
  policy:string;
  decision:string;
  result:Result;
  thumbnails:string[];
}

export const copyExample:Example = {
  url:'eagle-copy.jpg', label:'River eagle · JPEG',
  alt:'The same eagle shown in a JPEG copy',
  description:'An ordinary JPEG export of the river eagle example, saved in the browser at quality 75.'
};

export function lookup(sample:Example):Recorded {
  // Bundled at build time. Never load a report from a pasted URL or file.
  const key=sample.url;
  if (!Object.hasOwn(archive.records,key)) throw new Error('No walkthrough is available for that example.');
  const record=archive.records[key as keyof typeof archive.records] as Recorded;
  if (record.policy!==ruleVersion || record.decision!==decide(record.result).kind) {
    throw new Error('The example needs updating. Reload FrameAssay.');
  }
  return record;
}

export async function readDemo(sample:Example,signal:AbortSignal) {
  const record=lookup(sample);
  const response=await fetch('./examples/'+sample.url,{signal,redirect:'error'});
  if (!response.ok) throw new Error('Could not load this example. Try again or choose a file.');
  const bytes=await response.arrayBuffer();
  if (await sha256(bytes)!==record.result.digest) throw new Error('The example has changed. Reload the app to update it.');
  const file=new File([bytes],sample.url,{type:record.result.format});
  return {file, ...record};
}
