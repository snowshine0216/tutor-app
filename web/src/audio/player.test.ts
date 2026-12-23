import { describe, it, expect } from 'vitest';
import { makePlayer } from './player';
import { level } from './pcm';

const mockCtx = () => {
  const buffers: Float32Array[] = [];
  const stopped: number[] = [];
  const sources: Array<{ onended: (() => void) | null }> = [];
  const ctx = {
    currentTime: 0,
    destination: {},
    createBuffer: (_ch: number, len: number, _rate: number) => {
      const data = new Float32Array(len);
      return {
        duration: len / 24000,
        getChannelData: () => data,
      };
    },
    createBufferSource: () => {
      const idx = sources.length;
      const src = {
        buffer: null as { getChannelData: () => Float32Array } | null,
        onended: null as (() => void) | null,
        connect: () => undefined,
        start: () => { if (src.buffer) buffers.push(src.buffer.getChannelData()); },
        stop: () => { stopped.push(idx); },
      };
      sources.push(src);
      return src;
    },
  } as unknown as AudioContext;
  return { ctx, buffers, stopped, sources };
};

const pcmBytes = (amp: number, n = 480): ArrayBuffer => {
  const s = new Int16Array(n);
  for (let i = 0; i < n; i++) s[i] = Math.round(amp * 32767 * Math.sin((2 * Math.PI * i) / 48));
  return s.buffer;
};

describe('makePlayer (single-stage peak-limited speech output and flush)', () => {
  it('lifts quiet PCM without clipping loud PCM, keeps silence silent, and flushes cleanly on interruption', { meta: { guards: ['R129.2'] } }, () => {
    const { ctx, buffers, stopped, sources } = mockCtx();
    const events: boolean[] = [];
    const player = makePlayer(ctx, (on) => events.push(on));

    player.play(pcmBytes(0.1)); // quiet
    player.play(pcmBytes(0.95)); // loud
    player.play(pcmBytes(0)); // silent

    expect(buffers).toHaveLength(3);
    expect(level(buffers[0])).toBeGreaterThan(0.12);
    expect(buffers[1].reduce((m, x) => Math.max(m, Math.abs(x)), 0)).toBeLessThanOrEqual(0.92);
    expect(level(buffers[2])).toBe(0);
    expect(player.playing()).toBe(true);
    expect(events).toEqual([true]);

    // Flush stops all scheduled sources cleanly and clears playing state once
    player.flush();
    expect(stopped).toEqual([0, 1, 2]);
    expect(player.playing()).toBe(false);
    expect(events).toEqual([true, false]);

    // Late onended from flushed sources does not fire again
    sources.forEach((s) => s.onended?.());
    expect(events).toEqual([true, false]);
  });
});
