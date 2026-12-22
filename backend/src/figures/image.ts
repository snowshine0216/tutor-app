// Pure validation of a staged figure crop: PNG or JPEG only, by magic bytes. A crop is a small, bounded image from
// an untrusted client, so each format is proven well formed by an iterative, bounded parse (png.ts inflates the
// raster; jpeg.ts walks every marker). No dependency and no recursion.
import { MAX_BYTES, MAX_SIDE, sizeOk, type ImageCode, type Size } from './image-size';
import { inspectJpeg } from './jpeg';
import { inspectPng } from './png';

export { MAX_BYTES, MAX_SIDE };
export type { ImageCode };
export type FigureMime = 'image/png' | 'image/jpeg';
type Inspected = { ok: true; mime: FigureMime; width: number; height: number } | { ok: false; code: ImageCode };

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const fail = (code: ImageCode): Inspected => ({ ok: false, code });

export const inspectImage = (bytes: Buffer): Inspected => {
  if (bytes.length > MAX_BYTES) return fail('figure_too_large');
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIG);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) return fail(bytes.length ? 'figure_type_unsupported' : 'figure_corrupt');
  const size: Size | ImageCode = png ? inspectPng(bytes) : inspectJpeg(bytes);
  if (typeof size === 'string') return fail(size);
  return sizeOk(size) ? { ok: true, mime: png ? 'image/png' : 'image/jpeg', ...size } : fail('figure_dimensions');
};
