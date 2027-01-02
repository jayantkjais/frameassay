import { verify } from './cred.ts';
import { container, identify, maxVideoBytes, sha256 } from './files.ts';

// No image model session or ONNX runtime is created for this mode.
async function read(file:File) {
  if (!file.size || file.size>maxVideoBytes) throw Error('Unsupported input size.');
  const bytes=await file.arrayBuffer();
  const view=new Uint8Array(bytes);
  const format=container(view) ?? identify(view).format;
  if (format==='video/webm') throw Error('WebM has no supported credential reader.');
  const digest=await sha256(bytes);
  const credential=await verify(file.slice(0,file.size,format),format);
  return {digest,credential,format};
}

self.onmessage=({data}:MessageEvent<File>)=>{
  read(data).then(result=>self.postMessage({result}),()=>self.postMessage({error:true}));
};
