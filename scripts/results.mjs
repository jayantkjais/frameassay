import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { decide, pixelDecision, ruleVersion } from '../src/policy.ts';

const manifest = JSON.parse(await readFile('evaluation/holdout.json','utf8'));
const input = process.argv[2];
const external = input && input !== '--write';
if (external && process.argv.length!==3) throw Error('Pass one JSONL path to summarize a fresh run.');
const raw = await readFile(external ? input : 'evaluation/standard.jsonl','utf8');
const rows = raw.trimEnd().split('\n').map(line => JSON.parse(line));
const dev = JSON.parse(await readFile('evaluation/files.json','utf8'));
const devHashes = new Set(dev.map(r => r.sha256));
const digest = v => createHash('sha256').update(v).digest('hex');
const pipelineFiles = ['src/policy.ts','src/analyze.ts','src/inspect.ts','src/files.ts',
  'src/cred.ts','src/sample.ts','src/visual.ts','public/trust.json','models.lock.json','package-lock.json'];
const versions = await Promise.all(pipelineFiles.map(async file=>[file,digest(await readFile(file))]));
const pipeline = digest(JSON.stringify(versions));

assert.equal(manifest.length,326);
assert.equal(rows.length,manifest.length);
assert.equal(new Set(rows.map(r=>r.sha256)).size,manifest.length);
const samples = rows.map((row,i)=>{
  const expected = manifest[i];
  assert.equal(row.name,expected.name);
  assert.equal(row.sha256,expected.sha256);
  assert(!devHashes.has(row.sha256),'Pilot overlap');
  assert.equal(row.pipeline,pipeline,'This release uses a different pipeline. Re-evaluate it.');
  assert.equal(row.policy,versions[0][1]);
  assert(Number.isFinite(row.elapsedMs) && row.elapsedMs>=0);
  assert.equal(row.mode,'standard');
  assert.equal(row.ruleVersion,ruleVersion);
  assert.equal(row.report.digest,row.sha256);
  assert.equal(row.report.mode,'standard');
  assert.equal(row.report.kind,row.name.endsWith('.mp4')?'video':'image');
  assert.equal(row.decision,decide(row.report).kind);
  const frames = row.report.kind === 'image' ? [row.report] : row.report.frames;
  assert.deepEqual(frames.map(f=>pixelDecision(f,'standard').kind),row.frameLabels);
  assert(frames.every(f=>!f.failed.length));
  return {...row,label:expected.label,family:row.name.split('-')[0]};
});

const groups = [
  ['AI images','image','synthetic'], ['Photos','image','camera'],
  ['AI videos','video','synthetic'], ['Recordings','video','camera']
];
const familyNames = {
  coco:'COCO 2017',div:'DIV2K',genm:'MidJourney collection',genp:'Nano Banana Pro',
  genq:'GPT Image 2 collection', motiong:'Veo 3.1',motionp:'Pika 2.2',motions:'Sora',
  sport:'Kinetics Mini',wild:'DAVIS 2017'
};
function stats(group,selected) {
  const count = key => selected.filter(x=>x.decision===key).length;
  const res = {group,n:selected.length,signed:count('signed-ai')+count('signed-edit'),
    high:count('strong'),possible:count('possible'),low:count('weak'),uncertain:count('mixed')+count('unknown')};
  assert.equal(res.signed+res.high+res.possible+res.low+res.uncertain,res.n);
  return res;
}
const totals=groups.map(([group,kind,label])=>stats(group,samples.filter(s=>s.report.kind===kind && s.label===label)));
const families=Object.entries(familyNames).map(([key,group])=>stats(group,samples.filter(s=>s.family===key)));
const seconds = kind => {
  const times = samples.filter(s=>s.report.kind===kind).map(r=>r.elapsedMs).sort((a,b)=>a-b);
  const half = times.length/2;
  const med=(times[half-1]+times[half])/2;
  return (med/1000).toFixed(2)+' s median, '+(times[Math.ceil(.95*times.length)-1]/1000).toFixed(2)+' s at the 95th percentile';
};
const lines = stats=>stats.map(t=>[t.group.padEnd(23), ...[t.n,t.signed,t.high,t.possible,t.low,t.uncertain].map(x=>String(x).padStart(6))].join(' ')).join('\n');
const countWords = stats => stats.map(t=>t.signed+t.high+t.possible);
const [ai,fp,movie,fpMovie] = countWords(totals);
const intro = 'In a test of 326 files, we flagged '+ai+' of 125 generated images and '+movie+' of 36 generated clips, counting possible signals. We also flagged '+fp+' of 125 reference photos and '+fpMovie+' of 40 recorded clips.';
const note = 'This is a small, source-labeled test of standard mode. It cannot predict the accuracy on a new file. Reference labels may be imperfect. A low reading does not verify a camera capture.';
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
assert(rows.every(r=>r.environment.platform==='darwin' && r.environment.arch==='arm64' && r.environment.browser===rows[0].environment.browser));
const text = `FrameAssay · standard mode · policy ${ruleVersion}
Sample run started December 31, 2026 UTC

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

Host used Chrome ${rows[0].environment.browser} on macOS arm64.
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
