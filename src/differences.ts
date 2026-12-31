// Numerical comparison of two aligned, opaque sRGB previews. Do not convert
// this distance into a likelihood of manipulation, authenticity or ancestry.
export function differences(a:Uint8ClampedArray,b:Uint8ClampedArray, gain=6) {
  if (!a.length || a.length % 4 || a.length!==b.length) throw Error('The preview dimensions differ.');
  let total=0;
  const overlay=new Uint8ClampedArray(a.length);
  for (let i=0;i<a.length;i+=4) {
    for (let k=i;k<i+3;k++) {
      const d=Math.abs(a[k]!-b[k]!);
      total+=d;
      overlay[k]=d*gain;
    }
    overlay[i+3]=255;
  }
  return {overlay,mean:total/(a.length*.75)};
}

export function dimensions(w:number,h:number,w2:number,h2:number) {
  // Allow for rounding by up to one output pixel when resizing.
  const ratio=w/h;
  const aligned=Math.abs(w*h2-h*w2)<=Math.max(w,h,w2,h2);
  const width=ratio>=1?512:Math.max(1,Math.round(512*ratio));
  const height=ratio>=1?Math.max(1,Math.round(512/ratio)):512;
  return {width,height,aligned};
}
