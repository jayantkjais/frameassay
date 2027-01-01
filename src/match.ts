import { maxVideoBytes, sha256 } from './files.ts';

type Reference={label:string;digest:string};
type RecordValue=Record<string,unknown>;

const invalid=()=>new Error('Choose a FrameAssay JSON report. A screenshot or printable HTML file cannot be matched here.');
const object=(v:unknown):v is RecordValue=>typeof v==='object' && v!==null && !Array.isArray(v);

function reference(label:string,digest:unknown):Reference {
  if (typeof digest!=='string' || !/^[0-9a-f]{64}$/.test(digest)) throw invalid();
  return {label,digest};
}

function inspection(data:unknown,label?:string):Reference[] {
  if (!object(data) || data.schema!=='frameassay/v1' || !object(data.report) ||
      (data.kind!=='image' && data.kind!=='video')) throw invalid();
  const {report,extractedFrom}=data;
  if (label) {
    if (data.kind!=='image' || report.region || extractedFrom) throw invalid();
    return [reference(label,report.digest)];
  }
  if (extractedFrom!==undefined) {
    if (data.kind!=='image' || !object(extractedFrom)) throw invalid();
    return [reference('Extracted frame',report.digest),reference('Source video',extractedFrom.videoSha256)];
  }
  if (data.simulation!==undefined) {
    if (data.kind!=='image' || !object(data.simulation)) throw invalid();
    return [reference('Simulated JPEG',report.digest),reference('Source photo',data.simulation.sourceSha256)];
  }
  return [reference(report.region?'Full file for the selected area':data.kind==='video'?'Video':'Photo',report.digest)];
}

// This reads only fingerprints and uses our own labels. Never render imported
// text, trust an imported finding or use data from this file as a URL.
export function references(data:unknown):Reference[] {
  if (!object(data)) throw invalid();
  switch (data.schema) {
    case 'frameassay/signed-history/v1':
      return [reference('File checked for signed history',data.digest)];
    case 'frameassay/v1':
      return inspection(data);
    case 'frameassay/comparison/v1': {
      if (!object(data.A) || !object(data.B)) throw invalid();
      return [...inspection(data.A.inspection,'Photo A'),...inspection(data.B.inspection,'Photo B')];
    }
    default: throw invalid();
  }
}

export async function readReferences(file:Blob) {
  if (!file.size || file.size>1024*1024) throw Error('Choose a nonempty FrameAssay JSON file up to 1 MB.');
  let value:unknown;
  try { value=JSON.parse(await file.text()); }
  catch { throw invalid(); }
  return references(value);
}

export async function mediaDigest(file:Blob) {
  if (!file.size || file.size>maxVideoBytes) throw Error('Choose a nonempty media file up to 150 MB.');
  if (!globalThis.crypto?.subtle) throw Error('Open the HTTPS site or the offline app to match files.');
  return sha256(await file.arrayBuffer());
}

export function matchingFiles(list:Reference[],digest:string) {
  return list.filter(item=>item.digest===digest).map(item=>item.label);
}
