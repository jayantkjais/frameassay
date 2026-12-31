import { credentialText } from './report.ts';
import type { Origin } from './report.ts';
import { decide, pixelDecision, ruleVersion } from './policy.ts';
import type { Measurement, Mode, PixelReport, Result } from './types.ts';
import { duration, escapeText as esc } from './ui.ts';
import models from '../models.lock.json';
import trust from '../public/trust.json';

const printStyle = `
:root{font:16px/1.53 system-ui,sans-serif;color:#142b2b;background:#fff}
body{max-width:44rem;margin:auto;padding:clamp(16px,5vw,60px);overflow-wrap:anywhere}
header,footer{border-block:1px solid #98b5ab;padding:1rem 0}
header{display:flex;gap:1rem;justify-content:space-between;flex-wrap:wrap;border-top:4px solid #066853}
header b,h2{color:#065746}
h1{font-size:clamp(1.85rem,5vw,2.7rem);letter-spacing:-.038em;line-height:1.1;margin:2.3rem 0 .7rem}
h2{font-size:1.18rem;letter-spacing:-.015em;margin:2rem 0 .5rem;break-after:avoid}
p{margin:.5rem 0 1rem}section{break-inside:avoid}table{border-collapse:collapse;width:100%;font-size:.94rem;margin:.7rem 0}
th,td{text-align:right;padding:.53rem .2rem;border-bottom:1px solid #c2d4cf;font-variant-numeric:tabular-nums}
th:first-child{text-align:left;width:53%}tbody th{font-weight:500}
code,small,footer{font-size:.86rem;color:#3a5150}small,code{display:block;margin:.6rem 0}
footer{margin-top:2rem;border-bottom:0}
@media print{body{padding:0}:root{font-size:10pt}@page{margin:16mm}}
`;

function percentage(score:number) {
  if (score<.001) return '&lt;0.1';
  if (score>=.999) return '&gt;99.9';
  return (score*100).toFixed(1);
}

function row(measurement:Measurement,label?:string) {
  const name=models.find(m=>m.id===measurement.id)!.name;
  return '<tr><th scope="row">'+esc(name)+(label?' · '+esc(label):'')+'</th><td>'+
    percentage(measurement.primary)+'</td><td>'+percentage(measurement.resaved)+'</td></tr>';
}

function readings(pixels:PixelReport, mode:Mode, heading:string) {
  const result=pixelDecision(pixels,mode);
  const rows=pixels.measurements.map(m=>row(m)).join('')+pixels.views.map(m=>row(m,m.label)).join('');
  const table=rows?'<table><thead><tr><th scope="col">Model</th><th scope="col">Original</th><th scope="col">JPEG</th></tr></thead><tbody>'+rows+'</tbody></table>':'';
  const hint=pixels.sparkle?'<small>Possible four-point mark near the bottom right. Ordinary shapes can match. The mark does not affect any decision.</small>':'';
  const failed=pixels.failed.length?'<small>Missing readings for '+pixels.failed.map(esc).join(', ')+'.</small>':'';
  return '<section><h2>'+esc(heading)+'</h2><strong>'+esc(result.title)+'</strong><p>'+esc(result.detail)+'</p>'+table+failed+hint+'</section>';
}

// Deliberately self-contained. The file can be opened without the source
// media, scripts, model binaries, an internet connection or a CDN.
export function printable(result:Result, origin?:Origin, recorded=false) {
  const decision=decide(result);
  const [state,statement]=credentialText(result.credential);
  const area=result.kind==='image'?result.region:undefined;
  const label=origin?'Extracted frame':area?'Selected area':result.kind==='video'?'Video':'Image';
  const source=origin?'Extracted at '+duration(origin.time)+' from video <code>'+esc(origin.videoSha256)+'</code>':
    area?'Checked only '+area.width+' × '+area.height+' pixels at x '+area.x+', y '+area.y+'. The fingerprint identifies the full file.':
    'Embedded Content Credentials · '+state+'. '+statement;
  const samples=result.kind==='video'?
    '<p>Sampled '+result.frames.length+' frames from '+duration(result.duration)+'. Unsampled moments, audio and motion were outside this check. Similar frames count only once.</p>'+
    result.frames.map((frame,i)=>frame.repeatOf!==undefined?
      '<p>'+duration(frame.time)+' · similar to frame '+(frame.repeatOf+1)+', excluded from the video decision.</p>':
      readings(frame,'standard','Frame '+(i+1)+' · '+duration(frame.time))).join(''):
    readings(result,result.mode,'Pixel evidence');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FrameAssay · ${label} inspection</title><style>${printStyle}</style></head><body>
<header><b>FrameAssay</b><span>${label} · ${result.width} × ${result.height} px</span></header>
<main>${recorded ? '<p><strong>Recorded example.</strong> These measurements come from the bundled walkthrough.</p>' : ''}<h1>${esc(decision.title)}</h1><p>${esc(decision.detail)}</p>
<p><strong>This finding cannot establish authenticity.</strong> Check the original source before acting on it.</p>
<h2>File record</h2><p>${source}</p><code>SHA-256 · ${esc(result.digest)}</code>
<h2>How to read the scores</h2><p>Each model checks the pixels and a recompressed JPEG copy. Higher scores on the 0–100 scale indicate a stronger model response. They do not give the probability that a person used AI.</p>
${samples}</main>
<footer>FrameAssay · Rule set ${esc(ruleVersion)} · ${esc(result.mode)} mode · Trust lists ${esc(trust.revision.slice(0,12))}.<br>
This locally generated report is unsigned. A file fingerprint can identify matching bytes. It cannot authenticate the report.</footer></body></html>`;
}
