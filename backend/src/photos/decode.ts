// Shared JPEG upload validation (P10) for attempt photos and task photos.
import { z } from 'zod';
import { inspectJpeg } from '../figures/jpeg';

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2048;
const MAX_BASE64 = Math.ceil(MAX_BYTES / 3) * 4;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export const uploadBody = z.object({ image: z.string().min(1), mime: z.literal('image/jpeg') });
type DecodeResult = { ok: true; bytes: Buffer } | { ok: false; status: 400 | 413; code: string };

export const decodeJpeg = (image: string): DecodeResult => {
  if (image.length > MAX_BASE64) return { ok: false, status: 413, code: 'photo_too_large' };
  if (!BASE64.test(image) || image.length % 4 !== 0) return { ok: false, status: 400, code: 'bad_image' };
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length > MAX_BYTES) return { ok: false, status: 413, code: 'photo_too_large' };
  const magic = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const size = magic ? inspectJpeg(bytes) : 'bad';
  const valid = typeof size !== 'string' && size.width >= 1 && size.height >= 1 && size.width <= MAX_SIDE && size.height <= MAX_SIDE;
  return valid ? { ok: true, bytes } : { ok: false, status: 400, code: 'bad_image' };
};
