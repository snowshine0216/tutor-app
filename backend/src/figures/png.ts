// PNG proof of decodability without a decoder: iterate the chunks (length, CRC, order), then inflate the IDAT stream with
// a bound of exactly the scanline bytes the header promises. Over-long, short or truncated data is corrupt.
import { crc32, inflateSync } from 'node:zlib';
import { sizeOk, type ImageCode, type Size } from './image-size';

type Header = Size & { depth: number; color: number; interlace: number };
type Chunks = { idat: Buffer[]; plte: boolean };

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

const header = (b: Buffer): Header | null => {
  const [depth, color, compression, filter, interlace] = [b[24], b[25], b[26], b[27], b[28]];
  const valid = DEPTHS[color]?.includes(depth) && compression === 0 && filter === 0 && interlace <= 1;
  return valid ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20), depth, color, interlace } : null;
};

const rowBytes = (w: number, h: number, bits: number): number => (w > 0 && h > 0 ? h * (1 + Math.ceil((w * bits) / 8)) : 0);
const pass = (n: number, start: number, step: number): number => Math.max(0, Math.ceil((n - start) / step));

const expectedBytes = (h: Header): number => {
  const bits = CHANNELS[h.color] * h.depth;
  return h.interlace ? ADAM7.reduce((sum, [xs, ys, dx, dy]) => sum + rowBytes(pass(h.width, xs, dx), pass(h.height, ys, dy), bits), 0) : rowBytes(h.width, h.height, bits);
};

const crcOk = (b: Buffer, off: number, end: number): boolean => b.readUInt32BE(end - 4) === crc32(b.subarray(off + 4, end - 4));

// IHDR must be first, IDAT chunks contiguous, IEND last with nothing after it.
const walk = (b: Buffer): Chunks | null => {
  let [off, prev, idat, plte] = [8, '', [] as Buffer[], false];
  while (off + 12 <= b.length) {
    const end = off + 12 + b.readUInt32BE(off);
    const type = b.toString('latin1', off + 4, off + 8);
    if (end > b.length || !crcOk(b, off, end) || (type === 'IHDR') !== (off === 8)) return null;
    if (type === 'IDAT' && idat.length && prev !== 'IDAT') return null;
    if (type === 'IDAT') idat = [...idat, b.subarray(off + 8, end - 4)];
    plte = plte || type === 'PLTE';
    if (type === 'IEND') return end === b.length && idat.length ? { idat, plte } : null;
    [off, prev] = [end, type];
  }
  return null;
};

const inflates = (idat: Buffer[], expected: number): boolean => {
  try { return inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 }).length === expected; } catch { return false; }
};

export const inspectPng = (b: Buffer): Size | ImageCode => {
  const head = b.length >= 33 && b.readUInt32BE(8) === 13 && b.toString('latin1', 12, 16) === 'IHDR' ? header(b) : null;
  if (!head) return 'figure_corrupt';
  if (!sizeOk(head)) return 'figure_dimensions'; // before any inflate: a dimension bomb costs nothing
  const chunks = walk(b);
  const sound = chunks && (head.color !== 3 || chunks.plte) && inflates(chunks.idat, expectedBytes(head));
  return sound ? { width: head.width, height: head.height } : 'figure_corrupt';
};
