import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const models = JSON.parse(await readFile(new URL('../models.lock.json', import.meta.url)));

export async function verify(path, { bytes, sha256 }) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    size += chunk.length;
    hash.update(chunk);
  }
  if ((bytes && size !== bytes) || hash.digest('hex') !== sha256) {
    throw new Error('Unexpected file contents in ' + path + '. Check the pinned artifact before retrying.');
  }
}

async function fetchModel(model) {
  const target = 'weights/' + model.id + '.onnx';
  try {
    await verify(target, model);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const source = 'https://huggingface.co/' + model.source + '/resolve/' + model.revision + '/' + model.path;
  console.log('Getting ' + model.name + ' from ' + source);
  const result = await fetch(source, { signal: AbortSignal.timeout(600000) });
  if (!result.ok || !result.body) throw new Error('Model download failed (' + result.status + ')');
  const temp = target + '.' + process.pid + '.part';
  try {
    await writeFile(temp, result.body, { flag: 'wx' });
    await verify(temp, model);
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await mkdir('weights', { recursive: true });
  for (const model of models) await fetchModel(model);
  console.log('Verified all models.');
}
