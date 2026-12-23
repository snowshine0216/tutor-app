import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { inspectImage } from './image';
import { chunk, ihdr, jpeg, png, PNG_SIG, rasterRows, seg } from './test-images';

const code = (b: Buffer) => { const r = inspectImage(b); return r.ok ? 'ok' : r.code; };
const END = chunk('IEND', Buffer.alloc(0));
const idat = (rows: Buffer) => chunk('IDAT', deflateSync(rows));

describe('figure.attach: T107 review #9 media is proven decodable, not header-shaped', () => {
  it('T107 review #9: a PNG with a signature, IHDR and IEND but no IDAT is corrupt', { meta: { guards: ['R197.1'] } }, () => {
    const probe = Buffer.concat([PNG_SIG, chunk('IHDR', ihdr(16, 16)), END]);
    expect([probe.length, code(probe)]).toEqual([45, 'figure_corrupt']);
  });
  it('T107 review #9: a JPEG with 50,000 fill bytes is rejected by name and never overflows the stack', { meta: { guards: ['R197.2'] } }, () => {
    const probe = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50000, 0xff), Buffer.from([0xd9])]);
    expect(code(probe)).toBe('figure_corrupt');
    expect(code(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(50000, 0xff), Buffer.from([0xd9])]))).toBe('figure_corrupt');
  });
  it('T107 review #9: a PNG whose IDAT stream is truncated, over-long, short or CRC-damaged is corrupt', { meta: { guards: ['R197.3'] } }, () => {
    const whole = idat(rasterRows(1, 16, 16));
    const cut = Buffer.concat([whole.subarray(0, whole.length - 20), whole.subarray(whole.length - 4)]);
    const build = (data: Buffer) => Buffer.concat([PNG_SIG, chunk('IHDR', ihdr(16, 16)), data, END]);
    const flipped = Buffer.from(build(whole));
    flipped[40] ^= 0xff;
    expect([code(build(whole)), code(build(cut)), code(build(idat(rasterRows(1, 16, 17)))), code(build(idat(rasterRows(1, 16, 15)))), code(flipped)])
      .toEqual(['ok', 'figure_corrupt', 'figure_corrupt', 'figure_corrupt', 'figure_corrupt']);
  });
  it('T107 review #9: a PNG with a palette, 16-bit RGBA or Adam7 interlace is accepted only when its raster size matches', () => {
    const plte = chunk('PLTE', Buffer.alloc(3));
    const make = (hdr: Buffer, bytes: number, extra: Buffer[] = []) => Buffer.concat([PNG_SIG, chunk('IHDR', hdr), ...extra, idat(Buffer.alloc(bytes)), END]);
    expect(code(make(ihdr(16, 16, 8, 3), 16 * 17, [plte]))).toBe('ok');
    expect(code(make(ihdr(16, 16, 8, 3), 16 * 17))).toBe('figure_corrupt'); // palette image with no PLTE
    expect(code(make(ihdr(16, 16, 16, 6), 16 * (1 + 16 * 8)))).toBe('ok');
    expect(code(make(ihdr(16, 16, 16, 6), 16 * 16))).toBe('figure_corrupt');
    expect(code(make(ihdr(16, 16, 8, 0, 1), 286))).toBe('ok'); // the seven Adam7 passes of a 16x16 grey image
    expect(code(make(ihdr(16, 16, 8, 0, 1), 16 * 17))).toBe('figure_corrupt');
  });
  it('T107 review #9: a JPEG missing its scan or EOI, or with a damaged segment, is corrupt and a complete one is accepted', { meta: { guards: ['R197.4'] } }, () => {
    const whole = jpeg(24, 16);
    const sos = whole.indexOf(Buffer.from([0xff, 0xda]));
    const sof = whole.indexOf(Buffer.from([0xff, 0xc0]));
    const noScan = Buffer.concat([whole.subarray(0, sos), Buffer.from([0xff, 0xd9])]);
    const noEoi = Buffer.concat([whole.subarray(0, whole.length - 2), Buffer.from([0x00, 0x00])]);
    const noEntropy = Buffer.concat([whole.subarray(0, sos + 10), Buffer.from([0xff, 0xd9])]);
    const longSeg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.alloc(8)).subarray(0, 6), whole.subarray(2)]);
    const twoFrames = Buffer.concat([whole.subarray(0, sos), whole.subarray(sof, sos), whole.subarray(sos)]);
    expect([code(whole), code(noScan), code(noEoi), code(noEntropy), code(longSeg), code(twoFrames)])
      .toEqual(['ok', 'figure_corrupt', 'figure_corrupt', 'figure_corrupt', 'figure_corrupt', 'figure_corrupt']);
  });
  it('T107 review #9: a JPEG with a scan before its frame header is corrupt', () => {
    const whole = jpeg(16, 16);
    const sof = whole.indexOf(Buffer.from([0xff, 0xc0]));
    const sos = whole.indexOf(Buffer.from([0xff, 0xda]));
    const swapped = Buffer.concat([whole.subarray(0, sof), whole.subarray(sos, whole.length - 2), whole.subarray(sof, sos), Buffer.from([0xff, 0xd9])]);
    expect(code(swapped)).toBe('figure_corrupt');
  });
  it('T107 review #9: the generated JPEG fixture carries a frame, a scan, entropy data and EOI at any size', () => {
    [[8, 8], [30, 50], [1000, 1300]].forEach(([w, h]) => expect(inspectImage(jpeg(w, h))).toEqual({ ok: true, mime: 'image/jpeg', width: w, height: h }));
    expect(inspectImage(png(3, 9, 9)).ok).toBe(true);
  });
});
