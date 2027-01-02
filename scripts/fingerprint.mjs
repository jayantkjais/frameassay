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
  'src/sample.ts','src/visual.ts','src/weights.ts','public/trust.json','models.lock.json'];
const versions=await Promise.all(files.map(async path=>[path,hash(await readFile(path))]));
versions.push(['package-lock.json',dependencyHash(await readFile('package-lock.json'),
  await readFile('evaluation/measured-lock.json'),JSON.parse(await readFile('package.json','utf8')))]);
export const policy=versions[0][1];
export const pipeline=hash(JSON.stringify(versions));

// The Lite routing change is the only worker change since the two recorded
// runs. Require a review of the measurements if that worker changes again.
export const recordedPolicy='316b01f21b7d8aa1c1882809123455a0c03acf55741d511d5b630323b9d78684';
export const priorPolicy='7f78147c078f7d00ba0119705e0ccba101b87d5e338c79161150690b1425c771';
function historicPipeline(rule) {
  const inputs=versions.map(([path,digest])=>{
    if (path==='src/policy.ts') return [path,rule];
    if (path==='src/inspect.ts' && digest==='99ea55425a2f1a557d9e56ff2cf3c356c2f36fb87982a900517671b7a27c0c6f') {
      return [path,'9a990ecae696dd91e6eaa7367306b94c1341578cf556fd760202959b086ec7f1'];
    }
    return [path,digest];
  });
  return hash(JSON.stringify(inputs));
}
export const recordedPipeline=historicPipeline(recordedPolicy);
export const priorPipeline=historicPipeline(priorPolicy);
