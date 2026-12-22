// Synthetic figure crops for tests: a valid PNG (seeded raster, so different seeds are different pictures) and a valid
// baseline JPEG of any size. Both fully decode; the validator inflates the PNG and walks every JPEG marker.
import { crc32, deflateSync } from 'node:zlib';

export const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const chunk = (type: string, data: Buffer): Buffer => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
};

export const ihdr = (width: number, height: number, depth = 8, color = 0, interlace = 0): Buffer => {
  const d = Buffer.alloc(13);
  d.writeUInt32BE(width, 0);
  d.writeUInt32BE(height, 4);
  [depth, color, 0, 0, interlace].forEach((v, i) => d.writeUInt8(v, 8 + i));
  return d;
};

export const rasterRows = (seed: number, width: number, height: number): Buffer =>
  Buffer.concat(Array.from({ length: height }, (_, y) => Buffer.from([0, ...Array.from({ length: width }, (_, x) => (x * 7 + y * 13 + seed * 31) % 256)])));

export const png = (seed: number, width = 32, height = 32): Buffer => Buffer.concat([
  PNG_SIG, chunk('IHDR', ihdr(width, height)), chunk('IDAT', deflateSync(rasterRows(seed, width, height))), chunk('IEND', Buffer.alloc(0)),
]);

// A valid baseline grayscale JPEG of a flat mid-grey image: SOI, DQT (all ones), SOF0, DHT (one DC and one AC symbol),
// SOS, entropy data (every 8x8 block is "DC difference 0, end of block" = bits 0,0), EOI. Built here for any size; the
// 8x8 output was checked once by converting it with macOS `sips -s format png`, which decoded it.
export const seg = (marker: number, body: Buffer): Buffer => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
const dht = (kind: number): Buffer => seg(0xc4, Buffer.from([kind, 1, ...Array(15).fill(0), 0x00]));

export const jpeg = (width = 32, height = 32): Buffer => {
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  const entropy = Buffer.alloc(Math.max(1, Math.ceil((blocks * 2) / 8)), 0);
  if ((blocks * 2) % 8) entropy[entropy.length - 1] = 0xff >> ((blocks * 2) % 8); // pad the last byte with 1 bits
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]), seg(0xdb, Buffer.from([0, ...Array(64).fill(1)])),
    seg(0xc0, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])),
    dht(0x00), dht(0x10), seg(0xda, Buffer.from([1, 1, 0x00, 0, 63, 0])), entropy, Buffer.from([0xff, 0xd9]),
  ]);
};

export const b64 = (bytes: Buffer): string => bytes.toString('base64');
