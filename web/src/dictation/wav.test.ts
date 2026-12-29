import { describe, expect, it } from 'vitest';
import { bytesToBase64, concatInt16, encodeWav16k, MAX_SAMPLES, MIN_SAMPLES } from './wav';

describe('dictation wav builder', () => {
  it('encodes valid 16 kHz mono 16-bit PCM WAV bytes with matching length', () => {
    const frameA = new Int16Array([0, 1000, -1000, 32767]);
    const frameB = new Int16Array([-32768, 5]);
    const pcm = concatInt16([frameA, frameB], MAX_SAMPLES);
    const wav = encodeWav16k(pcm);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(12);
    expect(wav.byteLength).toBe(44 + 12);
    expect(view.getInt16(44 + 4, true)).toBe(-1000);
    expect(Buffer.from(bytesToBase64(wav), 'base64')).toEqual(Buffer.from(wav));
  });

  it('caps PCM length to 120s and exposes the 0.3s minimum', () => {
    expect(MIN_SAMPLES).toBe(4800);
    expect(MAX_SAMPLES).toBe(1_920_000);
    const big = new Int16Array(200);
    expect(concatInt16([big, big], 250)).toHaveLength(250);
  });
});
