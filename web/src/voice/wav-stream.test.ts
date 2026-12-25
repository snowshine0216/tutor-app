import { describe, it, expect } from 'vitest';
import { makeWavStreamParser, wavBlobFromPcm } from './wav-stream';

const header24k = (size = 0xffffffff): Uint8Array => {
  const b = new ArrayBuffer(44);
  const v = new DataView(b);
  const put = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, size, true); put(8, 'WAVE');
  put(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true); v.setUint32(28, 48000, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  put(36, 'data'); v.setUint32(40, size, true);
  return new Uint8Array(b);
};

const sampleBytes = (vals: number[]): Uint8Array => new Uint8Array(new Int16Array(vals).buffer);

const samplesOf = (chunks: ArrayBuffer[]): number[] =>
  chunks.flatMap((c) => [...new Int16Array(c)]);

describe('makeWavStreamParser', () => {
  it('START: parses a 44-byte header split one byte at a time', () => {
    const p = makeWavStreamParser();
    const h = header24k();
    const all = [...h, ...sampleBytes([100, -200, 300])];
    const emitted = all.flatMap((byte) => p.feed(new Uint8Array([byte])));
    expect(p.sampleRate()).toBe(24000);
    expect(samplesOf(emitted)).toEqual([100, -200, 300]);
    expect(p.finish()).toBe(true);
  });

  it('START: keeps a split 16-bit sample byte across chunks', () => {
    const p = makeWavStreamParser();
    const pcm = sampleBytes([1234, -5678, 9012]);
    const c1 = new Uint8Array([...header24k(), ...pcm.subarray(0, 3)]);
    const c2 = pcm.subarray(3, 5);
    const c3 = pcm.subarray(5);
    const out = [...p.feed(c1), ...p.feed(c2), ...p.feed(c3)];
    expect(samplesOf(out)).toEqual([1234, -5678, 9012]);
    expect(p.finish()).toBe(true);
  });

  it('START: skips unknown chunks before data', () => {
    const p = makeWavStreamParser();
    const h = header24k();
    const list = new Uint8Array([0x4c, 0x49, 0x53, 0x54, 4, 0, 0, 0, 1, 2, 3, 4]);
    const bytes = new Uint8Array([...h.subarray(0, 36), ...list, ...h.subarray(36), ...sampleBytes([42])]);
    expect(samplesOf(p.feed(bytes))).toEqual([42]);
    expect(p.finish()).toBe(true);
  });

  it('FAIL: rejects non-WAV bytes and truncated streams', () => {
    const p = makeWavStreamParser();
    expect(() => p.feed(new TextEncoder().encode('not-a-valid-wav-payload'))).toThrow(/WAV/i);
    const q = makeWavStreamParser();
    q.feed(header24k().subarray(0, 20));
    expect(q.finish()).toBe(false);
    const r = makeWavStreamParser();
    r.feed(header24k());
    expect(r.finish()).toBe(false);
  });

  it('wavBlobFromPcm writes exact RIFF and data lengths', async () => {
    const pcm = sampleBytes([1, 2, 3, 4]);
    const blob = wavBlobFromPcm([pcm.buffer.slice(0) as ArrayBuffer], 24000);
    const buf = new DataView(await blob.arrayBuffer());
    expect(buf.byteLength).toBe(44 + 8);
    expect([buf.getUint32(4, true), buf.getUint32(24, true), buf.getUint32(40, true)]).toEqual([36 + 8, 24000, 8]);
  });
});
