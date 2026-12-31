import { Context, createC2pa, Reader } from '@contentauth/c2pa-web';
import trust from '../public/trust.json';
import { sha256 } from './files.ts';
import { interpretCredential } from './policy.ts';
import type { Credential, Format } from './types.ts';

async function readAnchors(list: typeof trust.lists[number]) {
  const response = await fetch(new URL('./'+list.file,import.meta.url));
  if (!response.ok) throw new Error('Trust list unavailable.');
  const bytes = await response.arrayBuffer();
  if (await sha256(bytes) !== list.sha256) throw new Error('Trust list integrity check failed.');
  return new TextDecoder().decode(bytes);
}

export async function verify(bytes: Blob, format: Format): Promise<Credential> {
  const [anchors, timestampAnchors] = await Promise.all(trust.lists.map(readAnchors));
  if (!anchors || !timestampAnchors) throw new Error('Incomplete trust lists.');
  const sdk = await createC2pa({wasmSrc:new URL('./runtime/c2pa.wasm',import.meta.url).href});
  let reader: Reader | null = null;
  try {
    const context = new Context({
      verify: {
        verifyAfterReading:true, verifyTrust:true, verifyTimestampTrust:true,
        remoteManifestFetch:false, ocspFetch:false
      },
      trust:{ trustAnchors:anchors },
      tsaTrust:{ trustAnchors:timestampAnchors }
    });
    reader = await Reader.fromBlob(sdk, format, bytes, context);
    return interpretCredential(reader ? await reader.json() : null);
  } finally {
    try { await reader?.free(); } finally { sdk.dispose(); }
  }
}
