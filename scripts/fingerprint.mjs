import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const hash = bytes=>createHash('sha256').update(bytes).digest('hex');
const files = ['src/policy.ts','src/analyze.ts','src/inspect.ts','src/files.ts','src/cred.ts',
  'src/sample.ts','src/visual.ts','src/weights.ts','public/trust.json','models.lock.json','package-lock.json'];
const versions=await Promise.all(files.map(async path=>[path,hash(await readFile(path))]));
export const policy=versions[0][1];
export const pipeline=hash(JSON.stringify(versions));
