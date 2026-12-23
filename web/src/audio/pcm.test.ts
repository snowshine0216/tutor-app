import { describe, it, expect } from 'vitest';
import { downsample, toInt16, int16ToFloat, frames16k, level, normalizeSpeech, FRAME_SAMPLES } from './pcm';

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
  it('normalizeSpeech lifts quiet speech cleanly without clipping loud speech or amplifying silence', { meta: { guards: ['R129.1'] } }, () => {
    const sine = (amp: number, n = 480) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * i) / 48));
    const peak = (f: Float32Array) => f.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

    // Silence stays exact zero
    const silent = normalizeSpeech(new Float32Array(480));
    expect(level(silent)).toBe(0);

    // Quiet PCM is lifted measurably while keeping headroom
    const quietIn = sine(0.12);
    const quietOut = normalizeSpeech(quietIn);
    expect(level(quietOut)).toBeGreaterThan(level(quietIn) * 1.8);
    expect(peak(quietOut)).toBeLessThanOrEqual(0.92);

    // Normal PCM stays balanced without clipping
    const normalIn = sine(0.45);
    const normalOut = normalizeSpeech(normalIn);
    expect(level(normalOut)).toBeGreaterThanOrEqual(level(normalIn));
    expect(peak(normalOut)).toBeLessThanOrEqual(0.92);

    // Loud PCM is peak-limited, never clips past 0.95
    const loudIn = sine(0.98);
    const loudOut = normalizeSpeech(loudIn);
    expect(peak(loudOut)).toBeLessThanOrEqual(0.92);
  });
});
