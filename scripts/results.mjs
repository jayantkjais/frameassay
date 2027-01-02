import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pipeline } from './fingerprint.mjs';
import { ruleVersion } from '../src/policy.ts';
import { measurements, summarize, lines } from './measurements.mjs';

const input = process.argv[2];
const external = input && input !== '--write';
if (external && process.argv.length!==3) throw Error('Pass one JSONL path to summarize a fresh run.');
const samples=await measurements('standard',external?input:undefined);
const {totals,families}=summarize(samples);
const seconds = kind => {
  const times = samples.filter(s=>s.report.kind===kind).map(r=>r.elapsedMs).sort((a,b)=>a-b);
  const half = times.length/2;
  const med=(times[half-1]+times[half])/2;
  return (med/1000).toFixed(2)+' s median, '+(times[Math.ceil(.95*times.length)-1]/1000).toFixed(2)+' s at the 95th percentile';
};
const countWords = stats => stats.map(t=>t.signed+t.high+t.possible);
const [ai,fp,movie,fpMovie] = countWords(totals);
const intro = 'In a test of 326 files, we flagged '+ai+' of 125 generated images and '+movie+' of 36 generated clips, counting possible signals. We also flagged '+fp+' of 125 reference photos and '+fpMovie+' of 40 recorded clips.';
const note = 'The rules were revised after reviewing these examples. These are replayed scores from a small test. It cannot predict the accuracy on a new file. Reference labels may be imperfect. A low reading does not verify a camera capture.';
const falseAlarms = samples.filter(s=>s.label==='camera' && ['signed-ai','signed-edit','strong','possible'].includes(s.decision));
if (external) {
  console.log(intro);
  console.table(totals);
  console.table(families);
  console.log('Flagged reference files',falseAlarms.map(r=>r.name));
  console.log('Images',seconds('image'));
  console.log('Clips',seconds('video'));
  process.exitCode=0;
} else {
assert.deepEqual(falseAlarms.map(f=>[f.name,f.decision]),[['div-46.png','possible'],['div-49.png','strong']]);
assert(samples.every(r=>r.environment.platform==='darwin' && r.environment.arch==='arm64' && r.environment.browser===samples[0].environment.browser));
const text = `FrameAssay · standard mode · policy ${ruleVersion}
Rule ${ruleVersion} replay of measurements recorded December 31, 2026 UTC.
The examples informed development. Timings describe the original run.

${intro}

Set                        Total Signed Strong  Poss.    Low   Open
${lines(totals)}

By source
${lines(families)}

Signed means an active, trusted credential recorded AI use. Strong means
consistent high scores under the decision rules. Possible means weaker or
conflicting evidence. Low means no clear AI signal. Open includes conflicting
readings, insufficient detail and sensitivity to image processing.

${samples.filter(s=>s.decision==='mixed').length} mixed readings, ${samples.filter(s=>s.decision==='unknown').length} insufficient samples, 0 runtime errors.
The two flagged reference photos were DIV2K 0894 (possible) and 0829 (strong).
The reference collections predate today's generative models. They can still
contain retouching, compression and non-photographic content.

Host used Chrome ${samples[0].environment.browser} on macOS arm64.
${samples[0].environment.isolated ? 'Cross-origin isolated local app.' : 'Single-threaded WebAssembly, as on static hosting.'}
Images · ${seconds('image')}
Videos · ${seconds('video')}
Timings include local processing after file selection. Other workloads ran
on the same machine. Cold starts, devices and file sizes change the timing.

${note}

Each file counts once. A video sample may contain multiple related frames.
The 108-file development set was excluded by SHA-256. The trial used distinct
files, not necessarily unseen subjects, providers or generator families.
Upstream model training overlap is unknown. No Instagram comparison was run.
No audio, identity, speech, edit-localization or real-world prevalence test
is implied. Extended mode, regions and individual frame checks are separate.

The repository contains the URL and hash manifest, raw outcomes and the
recalculation script. No benchmark media is embedded in the results.
Pipeline SHA-256  ${pipeline}
`;
const outputs = new Map([
  ['public/evaluation.json',JSON.stringify({title:intro,note,rows:totals},null,2)+'\n'],
  ['public/evaluation.txt',text]
]);
for (const [file,content] of outputs) {
  if (process.argv.includes('--write')) await writeFile(file,content);
  else assert.equal(await readFile(file,'utf8'),content,'Run node scripts/results.mjs --write to update the measured summary.');
}
console.log(text.split('By source')[0]);
}
