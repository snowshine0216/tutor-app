// Pure validation of a staged figure crop: PNG or JPEG only, by magic bytes, with the dimensions read from the
// header and the stream checked for truncation. No decoding and no dependency; a crop is a small, bounded image.
export const MAX_BYTES = 512 * 1024;
export const MAX_SIDE = 2048;
const MIN_SIDE = 8;

export type FigureMime = 'image/png' | 'image/jpeg';
export type ImageCode = 'figure_corrupt' | 'figure_too_large' | 'figure_dimensions' | 'figure_type_unsupported';
type Inspected ={ ok: true; mime: FigureMime; width: number; height: number } | { ok: false; code: ImageCode };

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const NO_LENGTH = (m: number) => m === 0x01 || (m >= 0xd0 && m <= 0xd8);

type Size = { width: number; height: number };
const fail = (code: ImageCode): Inspected => ({ ok: false, code });

const pngSize = (b: Buffer): Size | null => {
  const whole = b.length >= 33 && b.subarray(12, 16).toString('latin1') === 'IHDR' && b.subarray(-12).equals(PNG_IEND);
  return whole ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null;
};

// Walk the marker segments to the first start-of-frame; a start-of-scan before it, or a short read, is corrupt.
const jpegSize = (b: Buffer): Size | null => {
  if (b.length < 4 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return null;
  const scan = (i: number): Size | null => {
    if (i + 4 > b.length || b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (SOF.has(m)) return i + 9 <= b.length ? { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) } : null;
    if (m === 0xff) return scan(i + 1);
    return m === 0xda ? null : scan(i + 2 + (NO_LENGTH(m) ? 0 : b.readUInt16BE(i + 2)));
  };
  return scan(2);
};

const sizeOk = (s: Size) => [s.width, s.height].every((v) => Number.isInteger(v) && v >= MIN_SIDE && v <= MAX_SIDE);

export const inspectImage = (bytes: Buffer): Inspected => {
  if (bytes.length > MAX_BYTES) return fail('figure_too_large');
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIG);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) return fail(bytes.length ? 'figure_type_unsupported' : 'figure_corrupt');
  const size = png ? pngSize(bytes) : jpegSize(bytes);
  if (!size) return fail('figure_corrupt');
  return sizeOk(size) ? { ok: true, mime: png ? 'image/png' : 'image/jpeg', ...size } : fail('figure_dimensions');
};
