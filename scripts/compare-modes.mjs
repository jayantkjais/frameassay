// Recalculate comparisons from complete browser runs, without using media
// files. Never estimate the effect of a JPEG export from the model scores
// of the original. The input is a fresh inspection of the re-encoded file.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pipeline } from './fingerprint.mjs';
import { ruleVersion } from '../src/policy.ts';
import { compare, lines, measurements, summarize } from './measurements.mjs';

const args=process.argv.slice(2);
const external=args.length===3;
if (!external && !(args.length===0 || (args.length===1 && args[0]==='--write'))) {
  throw Error('Use --write, no arguments, or three paths for the standard, extended and JPEG runs.');
}
const [standard,extended,jpeg]=await Promise.all(['standard','extended','jpeg75'].map((mode,i)=>
  measurements(mode,external?args[i]:undefined)));
const files=new Map(standard.map(row=>[row.sha256,row]));
for (const entry of [...extended,...jpeg]) {
  const base=files.get(entry.sha256);
  assert.deepEqual(entry.environment,base.environment,'Use the same browser and host configuration for paired runs.');
  assert.equal(entry.report.width,base.report.width);
  assert.equal(entry.report.height,base.report.height);
  if (!entry.resave) assert.deepEqual(entry.report.credential,base.report.credential);
}
const {totals}=summarize(standard);
const longer=compare(standard,extended);
const copies=compare(standard,jpeg);

function details({rows,families}) {
  const header='Set                      Total Signed Strong  Poss.    Low   Open';
  const movements=rows.map(({group,inclusive:a,strict:b})=>group.padEnd(23)+
    [a.raised,a.cleared,b.raised,b.cleared].map(n=>String(n).padStart(8)).join(' ')).join('\n');
  return [header,lines(rows),'',lines(families),'',
    'Change from standard    With possible   Strict only',
    'Set                       Added  Removed   Added  Removed',movements].join('\n');
}
function flaggedNames(samples) {
  const flagged=samples.filter(s=>s.label==='camera' &&
    ['signed-ai','signed-edit','strong','possible'].includes(s.decision));
  return flagged.map(r=>r.name+' ('+r.decision+')').join(', ') || 'None';
}

const signers=jpeg.filter(row=>files.get(row.sha256).decision.startsWith('signed-'));
const changed=jpeg.filter(row=>row.report.digest!==row.sha256);
const nFrames=list=>list.filter(x=>x.report.kind==='video').reduce((sum,x)=>sum+x.report.frames.length,0);
const readable=`FrameAssay · paired tests · rule set ${ruleVersion}
Chrome ${standard[0].environment.browser} · ${standard[0].environment.platform} ${standard[0].environment.arch}
Pipeline SHA-256  ${pipeline}

We checked the same files under different conditions. There are 326
distinct source files. The 250 temporary JPEGs are copies of the stills,
so they are not 250 more independent examples.

1. Standard · original inputs
Set                      Total Signed Strong  Poss.    Low   Open
${lines(totals)}

Flagged reference files · ${flaggedNames(standard)}

2. Extended · same original inputs
For photos we added a third model, Smaug. For video we kept the same two
models but sampled up to twelve frames instead of six. Across 76 clips the
two runs sampled ${nFrames(standard)} and ${nFrames(extended)} frames respectively. Similar frames count once.

${details(longer)}

Flagged reference files · ${flaggedNames(extended)}

3. After one JPEG save · standard mode on a new copy
We drew each decoded still on white, at its original oriented dimensions.
Chrome encoded a JPEG at a requested quality of 75. Only that file reached
the checker. ${changed.length} of ${jpeg.length} files changed bytes. ${signers.length} signed findings were
present in the originals. None of the JPEG copies carried a readable
credential. Individual apps and devices encode differently.

${details(copies)}

Flagged reference files · ${flaggedNames(jpeg)}

Signed means a verified record declared AI generation or editing. Strong
and possible describe model responses. Open includes mixed evidence or
too little usable detail. A low signal cannot verify a camera capture.
Added and removed count individual files crossing the flag threshold
relative to standard mode on the original. Strict counts only signed AI
and strong signals. With possible also includes tentative flags.

Limitations
The dataset labels are reference points and can be wrong. The models may
have seen related examples during training. The source families are small
and uneven. Rule ${ruleVersion} was developed after looking at these files. The
published results replay the original scores from rule 1.1. They
cannot predict the probability of AI use in a particular file. Concurrent
runs shared the host, so elapsed times should not be compared across modes.
The video test concerns sampled pictures, without sound or motion analysis.
`;
const summary={extended:longer.rows,jpeg75:copies.rows};
if (!external) {
  for (const [name,content] of [
    ['public/trials.json',JSON.stringify(summary,null,2)+'\n'],
    ['public/trials.txt',readable]
  ]) {
    if (args[0]==='--write') await writeFile(name,content);
    else assert.equal(await readFile(name,'utf8'),content,'Recalculate the paired results with --write.');
  }
}
console.log(readable);
