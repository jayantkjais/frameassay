import { sha256 } from './files.ts';

type Weight = { id: string; bytes: number; sha256:string; name:string };
export const cacheName='frameassay.models.v1';

// The only eligible cache keys are fixed same-origin model URLs. The selected
// file, report, name and media digest never enter a request or this cache.
export async function readModel(model:Weight, notify:(text:string)=>void):Promise<Uint8Array> {
  const url=new URL('./weights/'+model.id+'.onnx',import.meta.url);
  url.searchParams.set('v',model.sha256.slice(0,16));
  let cache:Cache|undefined;
  if (url.protocol==='https:') {
    try {
      cache=await caches.open(cacheName);
      const saved=await cache.match(url);
      if (saved) {
        const cached=await saved.arrayBuffer();
        if (cached.byteLength===model.bytes && await sha256(cached)===model.sha256) return new Uint8Array(cached);
        await cache.delete(url);
      }
    } catch { cache=undefined; } // Storage may be disabled or full.
  }
  let failure:unknown;
  for (let attempt=0;attempt<2;attempt++) {
    try {
      if (attempt) notify('Retrying '+model.name);
      const response=await fetch(url, {credentials:'omit', referrerPolicy:'no-referrer',
        cache:attempt?'reload':'default', redirect:'error'});
      if (!response.ok || !response.body) throw new Error('The model could not be downloaded.');
      const reader=response.body.getReader();
      const buffer=new Uint8Array(model.bytes);
      let n=0,last=0;
      try {
        for (;;) {
          const packet=await reader.read();
          if (packet.done) break;
          if (packet.value.length>model.bytes-n) throw new Error('Unexpected model size.');
          buffer.set(packet.value,n);
          n+=packet.value.byteLength;
          const current=performance.now();
          if (current-last>300 || n===model.bytes) {
            last=current;
            notify('Loading '+model.name+' · '+(n/1e6).toFixed(1)+' of '+(model.bytes/1e6).toFixed(1)+' MB');
          }
        }
      } catch (e) {
        await reader.cancel().catch(()=>{});
        throw e;
      }
      if (n!==model.bytes || await sha256(buffer.buffer)!==model.sha256) {
        throw new Error('Model integrity check failed.');
      }
      if (cache) {
        try { await cache.put(url,new Response(buffer)); }
        catch { /* The verified bytes can still be used in memory. */ }
      }
      return buffer;
    } catch (e) { failure=e; }
  }
  throw failure;
}
