import type { InputKind, VideoKind } from './types.ts';

export const maxBytes = 20 * 1024 * 1024;
export const maxPixels = 32_000_000;

function header(format: InputKind, width: number, height: number) {
  if (!width || !height) throw new Error('This image has no readable dimensions.');
  if (width * height > maxPixels || Math.max(width,height) > 16384) {
    throw new Error('Choose an image up to 32 megapixels and 16,384 pixels per side.');
  }
  return { format, width, height };
}

// Parse dimensions before a decoder can allocate a very large canvas. Do not
// trust a filename or a MIME supplied by the clipboard.
export function identify(bytes: Uint8Array) {
  if (bytes.length > maxBytes) throw new Error('Choose an image of 20 MB or less.');
  if (bytes.length < 12) throw new Error('This file is empty or incomplete. Pick another image.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chars = (i:number, n:number) => String.fromCharCode(...bytes.subarray(i, i + n));
  const damaged = () => new Error('This image is incomplete or damaged. Try its original file.');
  const moving = () => new Error('Choose a still image. Animated files contain more than one frame.');

  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) {
    if (bytes.length < 33 || chars(12,4) !== 'IHDR' || v.getUint32(8) !== 13) throw damaged();
    for (let i = 8; i + 12 <= bytes.length;) {
      const type = chars(i+4,4);
      if (type === 'acTL') throw moving();
      if (type === 'IDAT') return header('image/png', v.getUint32(16), v.getUint32(20));
      i += 12 + v.getUint32(i);
    }
    throw damaged();
  }
  if (v.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 3 < bytes.length) {
      if (v.getUint8(i) !== 0xff) break;
      while (i < bytes.length && v.getUint8(i) === 0xff) i++;
      if (i + 3 > bytes.length) break;
      const marker = v.getUint8(i++);
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const n = v.getUint16(i);
      if (n < 2 || i+n > bytes.length) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4,0xc8,0xcc].includes(marker)) {
        if (n < 8) break;
        return header('image/jpeg',v.getUint16(i+5),v.getUint16(i+3));
      }
      i += n;
    }
    throw damaged();
  }
  if (chars(0,4) === 'RIFF' && chars(8,4) === 'WEBP') {
    const uint24 = (i:number) => v.getUint16(i,true) + (v.getUint8(i+2) << 16);
    for (let i = 12; i + 8 <= bytes.length;) {
      const type = chars(i,4);
      const n = v.getUint32(i+4,true);
      const p = i+8;
      if (p+n > bytes.length) throw damaged();
      if (type === 'ANIM' || type === 'ANMF') throw moving();
      if (type === 'VP8X' && n >= 10) {
        if (v.getUint8(p) & 2) throw moving();
        return header('image/webp',uint24(p+4)+1,uint24(p+7)+1);
      }
      if (type === 'VP8 ' && n >= 10) return header('image/webp',v.getUint16(p+6,true)&16383,v.getUint16(p+8,true)&16383);
      if (type === 'VP8L' && n >= 5 && v.getUint8(p) === 0x2f) {
        const dims = v.getUint32(p+1,true);
        return header('image/webp',(dims & 16383)+1,((dims >>> 14)&16383)+1);
      }
      i = p+n+(n & 1);
    }
    throw damaged();
  }
  throw new Error('Use a JPEG, PNG or WebP image. For an iPhone HEIC, export a JPEG first.');
}

export async function sha256(buffer: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256',buffer);
  return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
}

export const maxVideoBytes = 150 * 1024 * 1024;
export function container(b: Uint8Array): VideoKind | undefined {
  if (b.length < 12) return;
  const tag = (i:number) => String.fromCharCode(...b.subarray(i,i+4));
  if (tag(0) === '\x1aE\xdf\xa3') return 'video/webm';
  if (tag(4) !== 'ftyp') return;
  if (tag(8) === 'qt  ') return 'video/quicktime';
  if (/^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash|MSNV|F4V |3gp[4-9]|cmfc|mp71)$/.test(tag(8))) return 'video/mp4';
}

export async function validate(source: File) {
  if (!source.size) throw new Error('This file is empty. Choose a different file.');
  const video = container(new Uint8Array(await source.slice(0,64).arrayBuffer()));
  if (video) {
    if (source.size > maxVideoBytes) throw new Error('Choose a video up to 150 MB.');
    return { video:true as const, format:video };
  }
  if (source.size > maxBytes) throw new Error('Choose a photo up to 20 MB or a supported video up to 150 MB.');
  return { video:false as const, ...identify(new Uint8Array(await source.arrayBuffer())) };
}
