import type { Rect, Still } from './types.ts';
import { node, icon } from './ui.ts';
import { highlight } from './viewer.ts';

// All controls use original, oriented image coordinates. Rechecking a region
// never changes or re-encodes the original file.
export function regionEditor(r: Still, onCheck:(rect: Rect)=>void) {
  const box = node('inspectArea');
  const short = Math.min(r.width,r.height);
  if (short < 256) return;
  const initial = Math.min(short,Math.max(256,Math.round(short*.7)));
  box.hidden = false;
  box.innerHTML = `<details id="region">
    <summary><span>Inspect a specific area</span><span class="value">${icon('crop')}</span>${icon('plus')}</summary>
    <div class="explain"><p>Move the square to check part of this image. A crop is a separate, less reliable test. It cannot establish an edit.</p>
    <label>Size <input id="side" type="range" min="256" max="${short}" value="${initial}"></label>
    <label>Across <input id="x" type="range" min="0" max="100" value="50"></label>
    <label>Down <input id="y" type="range" min="0" max="100" value="50"></label>
    <div class="row"><output id="coords"></output><button class="button secondary" id="checkRegion">Check area ${icon('arrow')}</button></div></div>
    </details>`;
  const details = node<HTMLDetailsElement>('region');
  const coord = (name:string) => node<HTMLInputElement>(name).valueAsNumber;
  const position = () => {
    const size = coord('side');
    return {x:Math.round((r.width-size)*coord('x')/100),y:Math.round((r.height-size)*coord('y')/100),width:size,height:size};
  };
  const change = () => {
    const p = position();
    for (const btn of document.querySelectorAll<HTMLElement>('[data-view]')) btn.setAttribute('aria-pressed','false');
    node('coords').textContent = p.width+' × '+p.height+' px';
    node<HTMLInputElement>('x').disabled = p.width===r.width;
    node<HTMLInputElement>('y').disabled = p.height===r.height;
    if (details.open) highlight({x:p.x/r.width,y:p.y/r.height,width:p.width/r.width,height:p.height/r.height});
    else highlight();
  };
  details.oninput=change;
  details.ontoggle=()=>{
    // The toggle is asynchronous. Preserve a model window chosen meanwhile.
    if (box.contains(details) && (details.open || !document.querySelector('[data-view][aria-pressed=true]'))) change();
  };
  node('checkRegion').onclick = () => onCheck(position());
}
