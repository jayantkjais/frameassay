// Exploratory detector. This script never reads a filename, size or metadata.
// Estimate how much fine detail survives at different distances and how
// often neighboring color channels change together, on a fixed-size crop.
const size=192;

function patch(rgba) {
  const features=[];
  for(const step of [1,2,4]) {
    const sums=new Float64Array(14);
    const phase=new Float64Array(8);
    const offset=step*4, stride=offset*size;
    let n=0;
    for(let y=8;y<size-8;y++) for(let x=8;x<size-8;x++){
      const i=(y*size+x)*4;
      const derivative=k=>rgba[k]-rgba[k+offset]-rgba[k+stride]+rgba[k+offset+stride];
      const r=derivative(i),g=derivative(i+1),b=derivative(i+2);
      const luminance=(r+2*g+b)/4;
      const a=Math.abs(luminance);
      const chroma=(Math.abs(r-g)+Math.abs(b-g))/2;
      const left=derivative(i+1-offset),top=derivative(i+1-stride);
      const variation=Math.abs(rgba[i+1]-rgba[i+1+offset])+Math.abs(rgba[i+1]-rgba[i+1+stride]);
      const fine=Math.min(a,12);
      const flat=variation<8;
      sums[0]+=fine;
      sums[1]+=fine*fine;
      sums[2]+=Math.min(chroma,12);
      sums[3]+=Math.min(variation,36);
      sums[4]+=a<1;
      sums[5]+=chroma<1;
      sums[6]+=Math.sign(r*g)+Math.sign(b*g);
      sums[7]+=Math.sign(left*g)+Math.sign(top*g);
      sums[8]+=flat;
      sums[9]+=flat?fine:0;
      sums[10]+=flat?Math.min(chroma,12):0;
      sums[11]+=Math.min(Math.abs(left+g)+Math.abs(top+g),24);
      sums[12]+=Math.min(Math.abs(left-g)+Math.abs(top-g),24);
      sums[13]+=a>4*chroma;
      phase[x%8]+=fine;
      phase[y%8]+=fine;
      n++;
    }
    for(const total of sums) features.push(total/n);
    features.push((Math.max(...phase)-Math.min(...phase))/(1+sums[0]));
    features.push(sums[0]/(1+sums[3]),sums[2]/(1+sums[0]),sums[9]/(1+sums[8]),sums[10]/(1+sums[8]));
  }
  return features;
}

export async function measure(source,width,height) {
  const c=new OffscreenCanvas(size,size);
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  const result=[[],[]];
  const side=Math.min(width,height)*.55;
  for(const f of [.1,.5,.9]) {
    ctx.drawImage(source,(width-side)*f,(height-side)*(1-f),side,side,0,0,size,size);
    result[0].push(patch(ctx.getImageData(0,0,size,size).data));
    const copy=await createImageBitmap(await c.convertToBlob({type:'image/jpeg',quality:.75}));
    ctx.drawImage(copy,0,0);
    copy.close();
    result[1].push(patch(ctx.getImageData(0,0,size,size).data));
  }
  return result.map(rows=>rows[0].map((_,i)=>rows.map(row=>row[i]).sort((a,b)=>a-b)[1]));
}
