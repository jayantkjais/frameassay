export function node<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing UI element '+id);
  return element as T;
}

export const icon = (id: string) => '<svg class="ic" aria-hidden="true" width="20" height="20"><use href="#i-'+id+'"/></svg>';
export function escapeText(value: string) {
  const span = document.createElement('span');
  span.textContent = value;
  return span.innerHTML.replaceAll('"','&quot;').replaceAll("'",'&#39;');
}
export const unit = (n: number) => n.toString().padStart(2,'0');
export function duration(seconds:number) {
  const tenths = Math.round(seconds*10);
  return Math.floor(tenths/600)+':'+unit(Math.floor(tenths/10)%60)+'.'+tenths%10;
}
export const bytes = (size: number) => size < 1024*1024 ? Math.max(1,Math.round(size/1024))+' KB' :
  (size/1048576).toFixed(1)+' MB';
export function announce(text: string) { node('announce').textContent = text; }

// A delayed release lets browsers finish resolving the blob for the download.
export function download(name:string,content:string,format:'html'|'json') {
  const type=format==='html'?'text/html;charset=utf-8':'application/json';
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');
  link.href=url;
  link.download='frameassay-'+name+'.'+format;
  try { link.click(); } finally { setTimeout(()=>URL.revokeObjectURL(url),15000); }
}

export const examples = [
  {url:'fox.jpg',label:'Red fox',alt:'A red fox on a snowy slope',description:'Wildlife photograph published on Unsplash. The original camera file is unavailable.'},
  {url:'study.png',label:'Reading room',alt:'A reading chair in a sunlit library',description:'Labeled as a Nano Banana Pro generation by the dataset author.'},
  {url:'leopard.mp4',label:'Snow leopard',alt:'A snow leopard moving through a forest',description:'Generated clip from Rapidata’s Veo 3.1 comparison set.',poster:'leopard.jpg'},
  {url:'astronaut.png',label:'Eileen Collins',alt:'NASA portrait of astronaut Eileen Collins',description:'NASA portrait from the scikit-image collection. This is a known example of unstable model scores.'},
  {url:'eagle.png',label:'River eagle',alt:'An eagle fishing in a mountain river',description:'Labeled as a Nano Banana Pro generation by the dataset author.'}
];
export type Example = (typeof examples)[number];
