// Read bounded metadata blocks. Never search compressed pixels, captions,
// arbitrary prompts or filenames for brand names. Plain tags can be forged.
export type Tags = {
  claim: 'generated' | 'edited' | 'none' | 'conflict';
  tool?: string;
  fields: string[];
  credentials: boolean;
  partial: boolean;
};

const decoder = new TextDecoder('utf-8');
const maxBlock = 256 * 1024;
const generators = /^(?:GPT[- ]Image(?:[- ](?:1(?:\.5)?|2))?|DALL[·-]?E(?: [23])?|Midjourney|Stable Diffusion(?: XL)?|Adobe Firefly|Imagen [234]|Veo [23](?:\.1)?|Sora(?: 2)?|Nano Banana(?: Pro)?|ComfyUI)$/i;

export async function readTags(file:Blob, format:string, signal:AbortSignal):Promise<Tags> {
  const tags:Tags = {claim:'none',fields:[],credentials:false,partial:false};
  const text = (data:Uint8Array)=>decoder.decode(data);
  let budget = 2*1024*1024;
  let count = 0;
  function add(label:string) {
    if (!tags.fields.includes(label) && tags.fields.length<6) tags.fields.push(label);
  }
  function software(value:string) {
    const name=value.trim().slice(0,100);
    if (!generators.test(name)) return;
    if (tags.tool && tags.tool.toLowerCase()!==name.toLowerCase()) tags.claim='conflict';
    else tags.tool=name;
    add('Creation software');
  }
  function xmp(bytes:Uint8Array) {
    const data=text(bytes);
    // Limit recognition to declared fields in a metadata packet. This is
    // intentionally not a general-purpose XML parser or a signature verifier.
    if (!/<(?:x:xmpmeta|rdf:RDF)\b/i.test(data)) return;
    for (const match of data.matchAll(/(?:iptcExt|Iptc4xmpExt):DigitalSourceType\s*(?:=\s*["']|>\s*|>\s*<rdf:Bag>\s*<rdf:li>)https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)(?=["'<\s])/gi)) {
      const kind=match[1]!.toLowerCase().startsWith('composite')?'edited':'generated';
      tags.claim=tags.claim==='none'||tags.claim===kind?kind:'conflict';
      add('IPTC Digital Source Type');
    }
    for(const m of data.matchAll(/xmp:CreatorTool\s*(?:=\s*["']|>)([^<"']{1,100})["'<]/gi)) software(m[1]!);
  }
  async function chunk(offset:number,length:number) {
    signal.throwIfAborted();
    if (length<0 || offset<0 || length>budget || offset+length>file.size) {
      tags.partial=true;
      return new Uint8Array();
    }
    budget-=length;
    const data=new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());
    signal.throwIfAborted();
    return data;
  }
  // Only the Software entry in the first TIFF directory. Ignore GPS and user data.
  function exif(bytes:Uint8Array) {
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes.length<8) return;
    const le=v.getUint16(0)===0x4949;
    if ((!le && v.getUint16(0)!==0x4d4d)||v.getUint16(2,le)!==42) return;
    const dir=v.getUint32(4,le);
    if(dir+2>bytes.length) return;
    const n=Math.min(v.getUint16(dir,le),512);
    for(let i=0;i<n;i++){
      const p=dir+2+12*i;
      if(p+12>bytes.length) return;
      if(v.getUint16(p,le)!==0x131 || v.getUint16(p+2,le)!==2) continue;
      const size=v.getUint32(p+4,le);
      const start=size<=4?p+8:v.getUint32(p+8,le);
      if(size>0 && size<=100 && start+size<=bytes.length)
        software(text(bytes.subarray(start,start+size)).replace(/\0+$/,''));
    }
  }
  async function blocks(start:number,end:number,depth=0):Promise<void> {
    const jpeg=format==='image/jpeg', png=format==='image/png', webp=format==='image/webp';
    let offset=start;
    while(offset+4<=end) {
      if(++count>256 || budget<32){tags.partial=true;break}
      const header=await chunk(offset,Math.min(32,end-offset));
      if (header.length<4) break;
      const view=new DataView(header.buffer);
      let type='', length=0, skip=8, pad=0;
      if(jpeg){
        if(header[0]!==255){tags.partial=true;break}
        const id=header[1];
        if(id===0xda||id===0xd9)break;
        length=view.getUint16(2)-2;
        type=id===0xe1?'APP1':id===0xeb?'APP11':'';
        skip=4;
      }else{
        if(header.length<8){tags.partial=true;break}
        type=text(header.subarray(webp?0:4,webp?4:8));
        const size=view.getUint32(webp?4:0,webp);
        if(png||webp){
          length=size;
          pad=png?4:size%2;
          if(type==='IEND')break;
        }else if(size===1 && header.length>=16){
          skip=16;
          length=Number(view.getBigUint64(8))-16;
        }else length=(size||end-offset)-8;
      }
      const pos=offset+skip;
      if(!Number.isSafeInteger(length)||length<0||pos+length+pad>end){tags.partial=true;break}
      offset=pos+length+pad;
      if(type==='caBX'||type==='C2PA'||(type==='APP11'&&text(header.subarray(4,6))==='JP')) tags.credentials=true;
      if(type==='uuid'&&length>=16) {
        const id=Array.from(header.subarray(skip,skip+16),x=>x.toString(16).padStart(2,'0')).join('');
        if(id==='d8fec3d61b0e483c92975828877ec481') tags.credentials=true;
        if(id==='be7acfcb97a942e89c71999491e3afac') {
          if(length<=maxBlock) xmp(await chunk(pos+16,length-16)); else tags.partial=true;
        }
      }
      if(depth<3 && ['moov','udta','meta'].includes(type)) {
        await blocks(pos+(type==='meta'?4:0),pos+length,depth+1);
      }
      if(!['iTXt','tEXt','zTXt','APP1','eXIf','EXIF','XMP ','XMP_','xml '].includes(type)) continue;
      if(length>maxBlock || length>budget || type==='zTXt'){tags.partial=true;continue}
      const data=await chunk(pos,length);
      if(type==='APP1'){
        if(text(data.subarray(0,6))==='Exif\0\0') exif(data.subarray(6));
        if(text(data.subarray(0,29))==='http://ns.adobe.com/xap/1.0/\0') xmp(data.subarray(29));
      }else if(type==='EXIF'||type==='eXIf') exif(data);
      else if(type==='tEXt'||type==='iTXt'){
        const i=data.indexOf(0);
        if(i<1 || i>79) continue;
        const key=text(data.subarray(0,i));
        let p=i+1;
        if(type==='iTXt'){
          if(data[p]!==0){ tags.partial=true;continue }
          p=data.indexOf(0,p+2)+1;
          if(!p) continue;
          p=data.indexOf(0,p)+1;
          if(!p) continue;
        }
        if(key==='Software')software(text(data.subarray(p)));
        if(key==='XML:com.adobe.xmp')xmp(data.subarray(p));
      }else xmp(data);
    }
  }
  if(format==='video/webm') tags.partial=true;
  else await blocks(format==='image/jpeg'?2:format==='image/png'?8:format==='image/webp'?12:0,file.size);
  return tags;
}
