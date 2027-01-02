import { manifest } from './manifest.mjs';
import { build } from 'esbuild-wasm';
import { copyFile, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { models, verify } from './models.mjs';

async function copy(from, to) {
  await mkdir(dirname(to), { recursive: true });
  await copyFile(from, to);
}

async function copyTree(from, to) {
  for (const file of await readdir(from, { withFileTypes: true })) {
    if (file.name.startsWith('.')) continue;
    const paths = [join(from, file.name), join(to, file.name)];
    if (file.isDirectory()) await copyTree(...paths);
    else if (file.isFile()) await copy(...paths);
  }
}

const trust = JSON.parse(await readFile('public/trust.json','utf8'));
for (const list of trust.lists) await verify('public/' + list.file, list);
await copyTree('public', 'dist');
for (const model of models) {
  const path = 'weights/' + model.id + '.onnx';
  const output = 'dist/' + path;
  await verify(path, model);
  const found = await stat(output).catch(() => undefined);
  if (found?.size !== model.bytes || !(await verify(output, model).then(() => true, () => false))) {
    await copy(path, output);
  }
}
const ort = 'node_modules/onnxruntime-web/dist/';
const c2pa = 'node_modules/@contentauth/c2pa-web/dist/';
for (const name of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  await copy(ort + name, 'dist/runtime/' + name);
}
await copy(c2pa + 'resources/c2pa_bg.wasm', 'dist/runtime/c2pa.wasm');
await copy('models.lock.json', 'dist/models.lock.json');
await build({
  entryPoints: ['src/compact.mjs', 'src/app.ts', 'src/inspect.ts', 'src/signed-worker.ts'],
  outdir: 'dist', format: 'esm', bundle: true, target: 'es2022',
  legalComments: 'eof', logLevel: 'silent', minify: false
});
await manifest();
