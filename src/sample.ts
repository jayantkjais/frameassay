// One sample per time interval. Of several candidates, prefer a detailed
// picture which differs from the previous interval. No use of model scores.
export type Probe = { time:number; luma:Uint8Array; detail:number };

export function describe(rgba: Uint8ClampedArray, time: number): Probe {
  const luma = new Uint8Array(32*18);
  let total = 0;
  for (let i=0; i<luma.length; i++) {
    const value = (54*rgba[i*4]! + 183*rgba[i*4+1]! + 19*rgba[i*4+2]!) >> 8;
    luma[i] = value;
    if (i % 32) total += Math.abs(luma[i-1]! - value);
    if (i >= 32) total += Math.abs(luma[i-32]! - value);
  }
  return {time,luma,detail:total/(2*luma.length-50)};
}

export function distance(a: Probe, b: Probe) {
  let sum = 0;
  for (let i=0; i<a.luma.length; i++) sum += Math.abs(a.luma[i]!-b.luma[i]!);
  return sum/a.luma.length;
}

export function select(probes: Probe[], previous?: Probe) {
  if (!probes.length) throw new Error('No video frames could be read.');
  const quality = (p:Probe) => Math.min(p.detail,40) + (previous ? Math.min(35,distance(p,previous)) / 2 : 0);
  return probes.reduce((best,next) => quality(next) > quality(best) ? next : best);
}

export function intervals(duration: number, extended: boolean) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 600) {
    throw new Error('Choose a seekable recording up to 10 minutes long.');
  }
  const count = Math.min(extended ? 12 : 6, Math.max(1, Math.ceil(duration * 5)));
  const probes = duration < 0.5 ? 1 : 3;
  return Array.from({length:count},(_,i) => Array.from({length:probes},(_,k) =>
    (i+(k+0.5)/probes)*duration/count));
}
