// Generate a digest for the non-generated inputs, then record every deployed file.
// Packaging verifies both lists. This catches stale bundles and stale public assets.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { hash } from './fingerprint.mjs';

async function filesIn(dir) {
  const paths=[];
  for(const item of await readdir(dir,{withFileTypes:true})) {
    if (item.name.startsWith('.')) continue;
    const path=dir+'/'+item.name;
    if (item.isDirectory()) paths.push(...await filesIn(path));
    else if (item.isFile()) paths.push(path);
    else throw Error('Expected an ordinary file: '+path);
  }
  return paths;
}

export async function manifest() {
  const files=['package.json','package-lock.json','models.lock.json','scripts/build.mjs','experiments/hybrid/photo.json','experiments/hybrid/video.json',
    'experiments/hybrid/infer.mjs','experiments/hybrid/video.mjs','experiments/hybrid/motion.mjs',
    'experiments/trace/features.mjs','experiments/trace/score.mjs','experiments/trace/compact.json','experiments/trace/combined.json','scripts/manifest.mjs',
    ...await filesIn('src'),...await filesIn('public')].sort();
  const source={};
  for(const name of files) source[name]=hash(await readFile(name));
  const output={};
  for(const name of ['dist/compact.js','dist/app.js','dist/inspect.js','dist/signed-worker.js',
    'dist/runtime/c2pa.wasm','dist/runtime/ort-wasm-simd-threaded.wasm','dist/runtime/ort-wasm-simd-threaded.mjs',
    'dist/runtime/ort.wasm.min.mjs']) output[name]=createHash('sha256').update(await readFile(name)).digest('hex');
  await writeFile('dist/.build-manifest.json',JSON.stringify({source,output},null,2)+'\n');
}
