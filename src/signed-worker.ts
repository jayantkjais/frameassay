import { verify } from './cred.ts';
import { validate, sha256 } from './files.ts';

// No image model session or ONNX runtime is created for this mode.
async function read(file:File) {
  const media=await validate(file);
  const digest=await sha256(await file.arrayBuffer());
  if (media.format==='video/webm') throw Error('WebM has no supported credential reader.');
  const credential=await verify(file.slice(0,file.size,media.format),media.format);
  return {digest,credential,format:media.format};
}

self.onmessage=({data}:MessageEvent<File>)=>{
  read(data).then(result=>self.postMessage({result}),()=>self.postMessage({error:true}));
};
