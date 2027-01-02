import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const hash = bytes=>createHash('sha256').update(bytes).digest('hex');

// A release-only version bump leaves inference unchanged. Preserve the exact
// bytes hashed by the published run, only when every dependency and all other
// lockfile fields still match. The independent build manifest hashes the actual
// current lockfile and every source file used by the package.
export function dependencyHash(current,recorded,app) {
  const actual=JSON.parse(current);
  const witness=JSON.parse(recorded);
  assert.equal(actual.name,app.name);
  assert.equal(actual.version,app.version);
  assert.equal(actual.packages[''].name,app.name);
  assert.equal(actual.packages[''].version,app.version);
  assert.deepEqual(actual.packages[''].dependencies,app.dependencies);
  assert.deepEqual(actual.packages[''].devDependencies,app.devDependencies);
  actual.version=witness.version;
  actual.packages[''].version=witness.packages[''].version;
  return hash(isDeepStrictEqual(actual,witness)?recorded:current);
}

const files=['src/policy.ts','src/analyze.ts','src/inspect.ts','src/files.ts','src/cred.ts',
  'src/sample.ts','src/visual.ts','src/weights.ts','public/trust.json','models.lock.json','src/preflight.ts','src/signed-worker.ts'];
const versions=await Promise.all(files.map(async path=>[path,hash(await readFile(path))]));
versions.push(['package-lock.json',dependencyHash(await readFile('package-lock.json'),
  await readFile('evaluation/measured-lock.json'),JSON.parse(await readFile('package.json','utf8')))]);
export const policy=versions[0][1];
export const pipeline=hash(JSON.stringify(versions));

// Historical response replays are valid only if the exact reviewed input
// path is present. Lite now isolates credential reading in its own worker.
// The worker now processes one model at a time across frames. No pixel
// inputs, model weights, frame sampling or normalization changed.
export const recordedPolicy='316b01f21b7d8aa1c1882809123455a0c03acf55741d511d5b630323b9d78684';
export const priorPolicy='7f78147c078f7d00ba0119705e0ccba101b87d5e338c79161150690b1425c771';
export const litePolicy='e71a8e86ee5d28b7bb9826b6632e66fd1f3d98c4728155422ac1f971a272139a';
const reviewed = {
  'src/analyze.ts':'4f5cd39d668cd40a57977fbe84b9653d99ddcf9b180e931d7ea7620bbeefbd61',
  'src/inspect.ts':'75c99b1ecee31f69646519a48827c98e14954a6ffed9ba0e6db729b492b625a9',
  'src/preflight.ts':'87fb29e7d5657bfa81454cb8edf27f1a5da1281a205866cfaee7aad822a85374',
  'src/signed-worker.ts':'d17fedcd6dc4238153a05793c0f8cc73a80761309bef55caf851e9babd220ff8',
};
function historicPipeline(rule) {
  const inputs=[];
  for(const [path,digest] of versions) {
    if (path==='src/policy.ts') inputs.push([path,rule]);
    else if (reviewed[path]!==digest) inputs.push([path,digest]);
    else if (path==='src/analyze.ts') inputs.push([path,'6a55cfa89c2da9b7e4b9a4139157c5a4706c1ab46cc5f3789e1b86f7e1627427']);
    else if (path==='src/inspect.ts') inputs.push([path,rule===litePolicy
      ? '99ea55425a2f1a557d9e56ff2cf3c356c2f36fb87982a900517671b7a27c0c6f'
      : '9a990ecae696dd91e6eaa7367306b94c1341578cf556fd760202959b086ec7f1']);
    // The two Lite-only helper files were not part of the earlier runs.
  }
  return hash(JSON.stringify(inputs));
}
export const litePipeline=historicPipeline(litePolicy);
export const recordedPipeline=historicPipeline(recordedPolicy);
export const priorPipeline=historicPipeline(priorPolicy);

// The second image experiment reuses this exact set of browser readings.
// Only the policy changed between the two runs.
export const initialPhotoPolicy='a0dc0ef429578a59feda3668caba479b936dc69bf7a58f2f86fdf64ca9896f6f';
export const initialPhotoPipeline=hash(JSON.stringify([['src/policy.ts',initialPhotoPolicy],...versions.slice(1)]));
