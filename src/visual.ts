import type { Rect } from './types.ts';

// Estimate whether a 9 by 9 grid tells us anything about scene structure.
// A field of gravel can have high detail inside every cell and very little
// variation between cells. The models can agree confidently on such photos.
export function limitations(data: Uint8ClampedArray, width: number, height: number): string[] {
  const reasons: string[] = [];
  const short = Math.min(width,height);
  if (short < 256) reasons.push('The shorter side has fewer than 256 pixels. Try a larger original.');
  if (Math.max(width,height) / short > 3) reasons.push('The models would see too little of this panorama. Select a smaller area.');
  const sums = new Float64Array(81);
  let total = 0, squares = 0, transparent = 0, same = 0;
  for (let y=0; y<144; y++) for (let x=0; x<144; x++) {
    const i = (144*y+x)*4;
    const luminance = (data[i]! + data[i+1]! + data[i+2]!)/3;
    if (data[i+3]! < 245) transparent++;
    if (x && data[i] === data[i-4] && data[i+1] === data[i-3] && data[i+2] === data[i-2]) same++;
    const index = (y>>4)*9 + (x>>4);
    sums[index] = sums[index]! + luminance/256;
    total += luminance;
    squares += luminance*luminance;
  }
  const n = 144*144;
  const variation = Math.sqrt(Math.max(0, squares/n - (total/n)**2));
  const regions = Math.sqrt(sums.reduce((s, m) => s+(m-total/n)**2,0)/81);
  if (transparent/n > 0.03) reasons.push('Transparent areas make the photo models unreliable.');
  if (regions < 7 || regions < variation*0.33) reasons.push('The image has very little scene structure or a repeating texture. The models can mistake this for AI.');
  else if (same/n > 0.60) reasons.push('Large areas of flat color can confuse photo models. Select just the photograph.');
  return reasons;
}

// Fit the outline locally at pixel resolution. This distinguishes
// the concave shape from an ordinary plus, square or diamond.
function fitsOutline(gray:Float32Array, edge:number, center:number, radius:number) {
  let n = 0, m = 0, sum = 0, sq = 0, inside = 0;
  for (let y=-radius+1; y<radius; y++) {
    const limit = radius - Math.sqrt(radius*radius - (radius-Math.abs(y))**2);
    for (let x=-radius+1; x<radius; x++) {
      const value = gray[center+y*edge+x]!;
      n++;
      sum += value;
      sq += value*value;
      if (Math.abs(x) <= limit) {
        inside += value;
        m++;
      }
    }
  }
  const denominator = Math.sqrt(m*(n-m)*(n*sq-sum*sum));
  return denominator>0 && (n*inside-m*sum)/denominator > 0.91;
}

// Look for a light, four-point mark in the lower-right corner. Compare the
// inner strokes to a narrow ring immediately outside them, in all quadrants.
// This is a visible-shape hint only. It never affects the model decision.
export function cornerHint(rgba: Uint8ClampedArray, edge: number): Rect | null {
  if (edge < 88 || rgba.length !== edge*edge*4) return null;
  const gray = new Float32Array(edge*edge);
  for (let i=0; i<gray.length; i++) gray[i] = (rgba[4*i]!+rgba[4*i+1]!+rgba[4*i+2]!)/3;
  let best: Rect | null = null;
  let bestScore = 0.72;
  for (let radius=8; radius<=38; radius+=2) {
    const offsets: number[] = [];
    const kinds: number[] = [];
    for (let dy=-radius; dy<=radius; dy+=2) for (let dx=-radius; dx<=radius; dx+=2) {
      const x = Math.abs(dx)/radius, y = Math.abs(dy)/radius;
      const v = Math.hypot(1-x,1-y);
      if (v > 1.03 || (v < 0.95 && v > 0.73)) {
        offsets.push(dy*edge+dx);
        kinds.push(v > 1 ? 1 : 0);
      }
    }
    const n = offsets.length;
    const count = kinds.reduce((a,b)=>a+b,0);
    const p = count/n;
    for (let cy=Math.max(radius, edge-88); cy<edge-radius-2; cy+=2) {
      for (let cx=Math.max(radius, edge-88); cx<edge-radius-2; cx+=2) {
        const i = cy*edge + cx;
        // Reject centers that do not stand out from their diagonal neighbors.
        const d = Math.round(radius*0.5);
        const around = (gray[i-d*edge-d]!+gray[i-d*edge+d]!+gray[i+d*edge-d]!+gray[i+d*edge+d]!)/4;
        if (gray[i]! - around < 12) continue;
        let sum=0, square=0, inside=0;
        for (let j=0; j<n; j++) {
          const level = gray[i+offsets[j]!]!;
          sum += level;
          square += level*level;
          inside += level*kinds[j]!;
        }
        const delta = inside/count - (sum-inside)/(n-count);
        const sd = Math.sqrt(Math.max(0,square/n - (sum/n)**2));
        const score = sd > 0 ? delta*Math.sqrt(p*(1-p))/sd : 0;
        if (delta > 15 && score > bestScore) {
          // A plain light disk can match the center and outer ring at
          // different scales. A four-point shape has narrow, bright tips
          // *farther out* than its dark diagonal shoulders.
          const tip = Math.round(0.65 * radius);
          const shoulder = Math.round(0.39 * radius);
          let arms = 0;
          for (const axis of [1,-1,edge,-edge]) {
            const normal = Math.abs(axis) === 1 ? edge : 1;
            const t = i + tip*axis;
            const peak = (gray[t-axis]! + gray[t]! + gray[t+axis]!)/3;
            const a = i + shoulder*axis;
            const flank = (gray[a-shoulder*normal]! + gray[a+shoulder*normal]!)/2;
            if (peak - flank > Math.max(9,delta*0.23)) arms++;
          }
          if (arms < 3) continue;
          let matched = false;
          for (let y=-1; y<=1 && !matched; y++) for (let x=-1; x<=1; x++) {
            if (fitsOutline(gray,edge,i+y*edge+x,radius)) { matched=true; break; }
          }
          if (!matched) continue;
          bestScore = score;
          best = {x:(cx-radius)/edge,y:(cy-radius)/edge,width:2*radius/edge,height:2*radius/edge};
        }
      }
    }
  }
  return best;
}
