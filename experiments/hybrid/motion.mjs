// Follow texture over short time intervals. Sampling at both native and
// normalized scales keeps fine noise separate from large changes in the scene.
const side = 144;
export function capture(video) {
  const w = video.videoWidth, h = video.videoHeight;
  const c = new OffscreenCanvas(side,side);
  try {
    const ctx = c.getContext('2d',{alpha:false,willReadFrequently:true});
    if (!ctx) throw Error('Cannot sample this video.');
    return [side, Math.min(w,h)].map(size=>{
      ctx.drawImage(video, Math.floor((w-size)/2), Math.floor((h-size)/2),
        size,size,0,0,side,side);
      const rgba = ctx.getImageData(0,0,side,side).data;
      const gray = new Float32Array(side*side);
      const edge = new Float32Array(gray.length);
      for (let i=0;i<gray.length;i++) gray[i]=(rgba[4*i]+2*rgba[4*i+1]+rgba[4*i+2])/4;
      for (let i=side+1;i<gray.length-side-1;i++) {
        edge[i]=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-side]-gray[i+side];
      }
      return {gray,edge};
    });
  } finally { c.width=c.height=0; }
}

function differences(a,b) {
  const values = [];
  // Compare flat and textured areas. Allow a small translation for camera motion.
  for (let y=8; y<side-8; y+=16) for (let x=8; x<side-8; x+=16) {
    const start=y*side+x;
    let best=Infinity, offset=0;
    for (let dy=-4;dy<=4;dy+=2) for (let dx=-4;dx<=4;dx+=2) {
      let err=0;
      const shift=dy*side+dx;
      for(let r=0;r<16;r+=4) for(let c=0;c<16;c+=4) {
        const i=start+r*side+c;
        err+=Math.abs(a.gray[i]-b.gray[i+shift]);
      }
      if (err<best || (err===best && !shift)) {best=err;offset=shift}
    }
    let still=0,delta=0,detail=0,drift=0,unchanged=0,vertical=0;
    for(let r=0;r<16;r++) for(let c=0;c<16;c++) {
      const i=start+r*side+c, j=i+offset;
      const d=a.gray[i]-b.gray[j];
      still+=Math.abs(a.gray[i]-b.gray[i]);
      delta+=Math.abs(d);
      detail+=Math.abs(a.edge[i])+Math.abs(b.edge[j]);
      drift+=Math.abs(a.edge[i]-b.edge[j]);
      vertical+=Math.abs(d-(a.gray[i-side]-b.gray[j-side]));
      unchanged+=+(Math.abs(d)<1);
    }
    values.push([still/256,delta/(still+1),detail/512,drift/(detail+1),
      unchanged/256,vertical/(1+delta),drift/(delta+1),drift/256]);
  }
  return values[0].flatMap((_,i)=>{
    const v=values.map(row=>row[i]).sort((a,b)=>a-b);
    return [v[6],v[32],v[57]];
  });
}

export function motion(first,second) {
  return first.flatMap((a,i)=>differences(a,second[i]));
}
export function spread(rows) {
  return rows[0].map((_,i)=>{
    const values=rows.map(row=>row[i]);
    const mean=values.reduce((a,b)=>a+b)/values.length;
    return Math.sqrt(values.reduce((sum,x)=>sum+(x-mean)**2,0)/values.length);
  });
}
