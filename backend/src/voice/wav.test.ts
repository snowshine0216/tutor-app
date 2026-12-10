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
