import { describe, it, expect, vi, afterEach } from 'vitest';

const header24k = (): Uint8Array => {
  const b = new ArrayBuffer(44);
  const v = new DataView(b);
  const put = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 0xffffffff, true); put(8, 'WAVE');
  put(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  put(36, 'data'); v.setUint32(40, 0xffffffff, true);
  return new Uint8Array(b);
};

type Src = { stop: () => void; onended: (() => void) | null };

const makeAudioCtxClass = (sources: Src[], stops: number[]) => class FakeAudioContext {
  state = 'running'; currentTime = 0; destination = {};
  resume = async () => { this.state = 'running'; };
  createBuffer = (_c: number, len: number) => ({ duration: len / 24000, getChannelData: () => new Float32Array(len) });
  createBufferSource = () => {
    const idx = sources.length;
    const src = { buffer: null, onended: null as (() => void) | null, connect: () => undefined, start: () => undefined, stop: () => { stops.push(idx); } };
    sources.push(src);
    return src;
  };
};

class FakeAudio {
  src = ''; onended: (() => void) | null = null; onerror: (() => void) | null = null;
  play = async () => undefined; pause = () => undefined;
}

const makeEnv = () => {
  const sources: Src[] = []; const stops: number[] = []; const sessionWrites: string[] = [];
  let sessionType = 'auto';
  const nav = { audioSession: { get type() { return sessionType; }, set type(v: string) { sessionType = v; sessionWrites.push(v); } } };
  vi.stubGlobal('AudioContext', makeAudioCtxClass(sources, stops));
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('document', { addEventListener: () => undefined });
  vi.stubGlobal('navigator', nav);
  return { sources, stops, sessionWrites, sessionType: () => sessionType };
};

const streamFetch = () => {
  const payload = new Uint8Array([...header24k(), ...new Uint8Array(24_000)]);
  let sent = false;
  let release: () => void = () => undefined;
  const hold = new Promise<void>((r) => { release = r; });
  const body = new ReadableStream<Uint8Array>({
    pull: async (ctl) => {
      if (!sent) { sent = true; ctl.enqueue(payload); return; }
      await hold;
      ctl.close();
    },
  });
  vi.stubGlobal('fetch', async () => new Response(body, { status: 200, headers: { 'content-type': 'audio/wav', 'x-cache': 'miss' } }));
  return { release: () => release() };
};

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('playback.ts browser wiring', () => {
  it('STOP: playback stop() flushes scheduled AudioBufferSourceNodes and restores audioSession once', async () => {
    const env = makeEnv();
    const { release } = streamFetch();
    const { readAloud } = await import('./playback');
    const states: string[] = [];
    readAloud('hi', 'zh', 'doubao', () => undefined, () => undefined, (s) => states.push(s));
    await vi.waitFor(() => expect(env.sources.length).toBe(1));
    readAloud('', 'zh', 'doubao', () => undefined, () => undefined);
    release();
    expect(env.stops).toEqual([0]);
    expect(env.sessionWrites).toEqual(['playback', 'auto']);
    expect(env.sessionType()).toBe('auto');
  });

  it('START: playback completes after response finishes and scheduled source ends', async () => {
    const env = makeEnv();
    const { release } = streamFetch();
    const { readAloud } = await import('./playback');
    const outcomes: string[] = []; const states: string[] = [];
    readAloud('hi', 'zh', 'doubao', () => undefined, () => undefined, (s) => states.push(s), (o) => outcomes.push(o));
    await vi.waitFor(() => expect(env.sources.length).toBe(1));
    release();
    await vi.waitFor(() => expect(states).toEqual(['loading', 'playing']));
    await new Promise((r) => setTimeout(r, 10));
    expect(outcomes).toEqual([]);
    env.sources[0].onended?.();
    expect([states, outcomes, env.sessionType()]).toEqual([['loading', 'playing', 'idle'], ['completed'], 'auto']);
  });
});
