// A fixed working set independent of photo resolution. No path, container,
// time, dimensions or metadata enter the classifier.
const side = 144;
const count = side * side;

function residualFeatures(channel) {
  const output = [];
  const residual = new Float32Array(count);
  const phase = new Float64Array(16);
  const vertical = new Float64Array(16);
  let sum = 0, energy = 0, smooth = 0, peaks = 0;
  for (let y = 1; y < side-1; y++) {
    for (let x = 1; x < side-1; x++) {
      const i = y*side+x;
      const d = 4*channel[i]-channel[i-1]-channel[i+1]-channel[i-side]-channel[i+side];
      const v = Math.sign(d)*Math.log1p(Math.abs(d));
      residual[i] = v;
      const a = Math.abs(v);
      phase[x%16] += a;
      vertical[y%16] += a;
      sum += a;
      energy += v*v;
      smooth += Math.abs(d)<1;
      peaks += Math.abs(d)>12;
    }
  }
  const n = (side-2)**2;
  output.push(sum/n, energy/n, smooth/n, peaks/n);
  for (const distance of [1,2,3,4,5,6,7,8,9,12,16]) {
    let signed = 0, absolute = 0, norm = 0;
    for (let y = 1; y < side-1-distance; y++) {
      for (let x = 1; x < side-1-distance; x++) {
        const i = y*side+x;
        const v = residual[i], a = residual[i+distance], b = residual[i+distance*side];
        signed += v*(a+b);
        absolute += Math.abs(v)*(Math.abs(a)+Math.abs(b));
        norm += 2*v*v;
      }
    }
    output.push(signed/(norm+1), absolute/(norm+1));
  }
  // Compare periodic components without assuming a particular crop origin.
  for (const period of [2,4,8,16]) {
    let power = 0;
    for (const axis of [phase,vertical]) {
      let real = 0, imaginary = 0;
      for (let k = 0; k < 16; k++) {
        const angle = 2*Math.PI*k/period;
        const weight = axis[k]/(k===0||k===15 ? 8 : 9);
        real += weight*Math.cos(angle);
        imaginary += weight*Math.sin(angle);
      }
      power += real*real+imaginary*imaginary;
    }
    output.push(Math.sqrt(power)/(sum+1));
  }
  return {output,residual};
}

function patch(data) {
  const light = new Float32Array(count), red = new Float32Array(count), blue = new Float32Array(count);
  for(let i=0; i<count; i++){
    const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
    light[i] = (r+2*g+b)*.25;
    red[i] = r-g;
    blue[i] = b-g;
  }
  const channels = [light,red,blue].map(residualFeatures);
  const out = channels.flatMap(c=>c.output);
  for(const [a,b] of [[0,1],[0,2],[1,2]]) {
    const left = channels[a].residual, right = channels[b].residual;
    let xy=0,xx=0,yy=0,abs=0;
    for(let i=0; i<count; i++){
      const p=left[i]*right[i];
      xy+=p;
      abs+=Math.abs(p);
      xx+=left[i]**2;
      yy+=right[i]**2;
    }
    out.push(xy/Math.sqrt(1+xx*yy),abs/Math.sqrt(1+xx*yy));
  }
  return out;
}

export function sampleFrame(input,width,height) {
  if(Math.min(width,height)<side) throw Error('Choose a file at least 144 pixels on both sides.');
  const canvas = new OffscreenCanvas(side,side);
  const ctx = canvas.getContext('2d',{willReadFrequently:true,alpha:false});
  if(!ctx) throw Error('Canvas unavailable.');
  const areas = [];
  try {
    for(const fraction of [.21,.5,.79]){
      const x = Math.round((width-side)*fraction);
      const y = Math.round((height-side)*(1-fraction));
      ctx.drawImage(input,x,y,side,side,0,0,side,side);
      areas.push(patch(ctx.getImageData(0,0,side,side).data));
    }
  } finally {
    canvas.width=canvas.height=0;
  }
  return pool(areas);
}

export function pool(rows) {
  if(!rows.length) throw Error('No usable samples.');
  return rows[0].map((_,i)=>{
    const values = rows.map(row=>row[i]).sort((a,b)=>a-b);
    const mid = Math.floor(values.length/2);
    return values.length%2 ? values[mid] : (values[mid-1]+values[mid])/2;
  });
}
