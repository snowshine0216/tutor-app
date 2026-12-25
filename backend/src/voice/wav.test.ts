import { describe, it, expect } from 'vitest';
import { wavFromPcm, pcmFromWav, chunkPcm } from './wav';

describe('wav', () => {
  it('round-trips PCM through a WAV container', () => {
    const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
    const wav = wavFromPcm(pcm, 16000);
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    expect(pcmFromWav(wav)).toEqual({ pcm, sampleRate: 16000, channels: 1, bitsPerSample: 16 });
  });
  it('rejects non-WAV input', () => {
    expect(() => pcmFromWav(Buffer.from('hello world, not a wav file'))).toThrow(/WAV/);
  });
  it('START: builds a 44-byte streaming WAV header with unknown length', async () => {
    const { wavStreamHeader } = await import('./wav');
    const h = wavStreamHeader(24000);
    expect([h.length, h.subarray(0, 4).toString(), h.subarray(8, 12).toString()]).toEqual([44, 'RIFF', 'WAVE']);
    expect([h.readUInt32LE(4), h.readUInt32LE(24), h.readUInt32LE(40)]).toEqual([0xffffffff, 24000, 0xffffffff]);
  });
});

describe('chunkPcm', () => {
  it('splits 16 kHz int16 audio into 640-byte (20 ms) packets', () => {
    const chunks = chunkPcm(Buffer.alloc(1600), 640);
    expect(chunks.map((c) => c.length)).toEqual([640, 640, 640]);
  });
  it('pads the last packet with silence', () => {
    const chunks = chunkPcm(Buffer.alloc(700, 1), 640);
    expect(chunks[1]?.subarray(0, 60).every((b) => b === 1)).toBe(true);
    expect(chunks[1]?.subarray(60).every((b) => b === 0)).toBe(true);
  });
});
