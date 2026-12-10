import { describe, it, expect } from 'vitest';
import { downsample, toInt16, int16ToFloat, frames16k, level, FRAME_SAMPLES } from './pcm';

describe('PCM helpers (mic → 16 kHz int16, server 24 kHz int16 → float)', () => {
  it('downsamples 48 kHz to 16 kHz by averaging each group of 3', () => {
    const out = downsample(Float32Array.from([0, 0.3, 0.6, 1, 1, 1]), 48000, 16000);
    expect(Array.from(out).map((x) => +x.toFixed(3))).toEqual([0.3, 1]);
  });
  it('handles a non-integer ratio (44.1 kHz) with the right length', () => {
    expect(downsample(new Float32Array(441), 44100, 16000).length).toBe(160);
  });
  it('converts float to int16 with clipping, and back', () => {
    expect(Array.from(toInt16(Float32Array.from([0, 1, -1, 2, -2, 0.5])))).toEqual([0, 32767, -32768, 32767, -32768, 16384]);
    expect(Array.from(int16ToFloat(Int16Array.from([0, 16384, -32768])))).toEqual([0, 0.5, -1]);
  });
  it('cuts 20 ms frames (320 samples) and carries the rest', () => {
    const r = frames16k(new Int16Array(0), new Int16Array(700));
    expect(r.frames.map((f) => f.length)).toEqual([FRAME_SAMPLES, FRAME_SAMPLES]);
    expect(r.carry.length).toBe(60);
  });
  it('level is the RMS, 0 for silence', () => {
    expect(level(new Float32Array(10))).toBe(0);
    expect(level(Float32Array.from([0.5, -0.5]))).toBeCloseTo(0.5);
  });
});
