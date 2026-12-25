import { describe, it, expect, vi, afterEach } from 'vitest';

const header24k = (dataBytes = 0xffffffff): Uint8Array => {
  const b = new ArrayBuffer(44); const v = new DataView(b);
  const put = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, dataBytes === 0xffffffff ? dataBytes : 36 + dataBytes, true); put(8, 'WAVE');
  put(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  put(36, 'data'); v.setUint32(40, dataBytes, true);
  return new Uint8Array(b);
};

type Src = { onended: (() => void) | null; stop: () => void };
type AudioLog = { plays: number; pauses: number; pausedWhilePlaying: boolean[]; playing: boolean; src: string; onended: (() => void) | null };

const makeAudioCtx = (addSource: (s: Src) => void) => class FakeAudioContext {
  state = 'running'; currentTime = 0; destination = {};
  resume = async () => { this.state = 'running'; };
  createBuffer = (_c: number, len: number, rate: number) => ({ duration: len / rate, getChannelData: () => new Float32Array(len) });
  createBufferSource = () => {
    const src: Src = { onended: null, stop: () => undefined };
    return Object.assign(src, { buffer: null, connect: () => undefined, start: () => addSource(src) });
  };
};

const makeFakeAudio = (log: AudioLog) => class FakeAudio {
  onended: (() => void) | null = null; onerror: (() => void) | null = null;
  get src() { return log.src; } set src(v: string) { log.src = v; }
  play = async () => { log.plays += 1; log.playing = true; log.onended = this.onended; };
  pause = () => { log.pauses += 1; log.pausedWhilePlaying = [...log.pausedWhilePlaying, log.playing]; log.playing = false; };
};

const setupEnv = () => {
  let sources: Src[] = [];
  const audio: AudioLog = { plays: 0, pauses: 0, pausedWhilePlaying: [], playing: false, src: '', onended: null };
  let sessionType = 'auto';
  const nav = { audioSession: { get type() { return sessionType; }, set type(v: string) { sessionType = v; } } };
  vi.stubGlobal('AudioContext', makeAudioCtx((s) => { sources = [...sources, s]; })); vi.stubGlobal('Audio', makeFakeAudio(audio));
  vi.stubGlobal('document', { addEventListener: () => undefined }); vi.stubGlobal('navigator', nav);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake-wav');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  return { get sources() { return sources; }, audio, sessionType: () => sessionType, drainAll: () => sources.forEach((s) => s.onended?.()) };
};

const flushMicrotasks = async (n = 8) => { for (let i = 0; i < n; i += 1) await Promise.resolve(); };

const makeControlledStream = () => {
  let ctl: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({ start: (c) => { ctl = c; } });
  return { body, send: (chunk: Uint8Array) => ctl!.enqueue(chunk), close: () => ctl!.close() };
};

const stubStreamFetch = (body: ReadableStream<Uint8Array>, cache: 'miss' | 'hit') => {
  vi.stubGlobal('fetch', async () => new Response(body, { status: 200, headers: { 'content-type': 'audio/wav', 'x-cache': cache } }));
};

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('playback.ts fast-arrival, gap and cache-hit edges', () => {
  it('LONG: a 30 s clip that arrives at once plays to the end', async () => {
    vi.useFakeTimers();
    const env = setupEnv();
    const s = makeControlledStream();
    s.send(new Uint8Array([...header24k(), ...new Uint8Array(30 * 48_000)])); s.close();
    stubStreamFetch(s.body, 'miss');
    const { readAloud } = await import('./playback');
    let states: string[] = []; let outcomes: string[] = [];
    readAloud('long', 'zh', 'doubao', () => undefined, () => undefined, (st) => { states = [...states, st]; }, (o) => { outcomes = [...outcomes, o]; });
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(12_000);
    expect([states, outcomes]).toEqual([['loading', 'playing'], []]);
    await vi.advanceTimersByTimeAsync(18_000);
    expect([states, outcomes]).toEqual([['loading', 'playing'], []]);
    env.drainAll();
    expect([states, outcomes, env.sessionType()]).toEqual([['loading', 'playing', 'idle'], ['completed'], 'auto']);
  });

  it('LONG: a 4 s gap in delivery is not the end of the line', async () => {
    vi.useFakeTimers();
    const env = setupEnv();
    const s = makeControlledStream();
    stubStreamFetch(s.body, 'miss');
    const { readAloud } = await import('./playback');
    let states: string[] = []; let outcomes: string[] = [];
    readAloud('gap', 'zh', 'doubao', () => undefined, () => undefined, (st) => { states = [...states, st]; }, (o) => { outcomes = [...outcomes, o]; });
    s.send(new Uint8Array([...header24k(), ...new Uint8Array(28_800)]));
    await flushMicrotasks();
    env.sources[0].onended?.();
    await vi.advanceTimersByTimeAsync(4_000);
    expect([states, outcomes, env.sessionType()]).toEqual([['loading', 'playing'], [], 'playback']);
    s.send(new Uint8Array(28_800)); s.close();
    await flushMicrotasks();
    env.drainAll();
    expect([states, outcomes, env.sessionType()]).toEqual([['loading', 'playing', 'idle'], ['completed'], 'auto']);
  });

  it('ONCE: a saved clip plays through the shared audio element', async () => {
    vi.useFakeTimers();
    const env = setupEnv();
    const s = makeControlledStream();
    s.send(new Uint8Array([...header24k(24_000), ...new Uint8Array(24_000)])); s.close();
    stubStreamFetch(s.body, 'hit');
    const { readAloud } = await import('./playback');
    let states: string[] = []; let outcomes: string[] = [];
    readAloud('saved', 'zh', 'doubao', () => undefined, () => undefined, (st) => { states = [...states, st]; }, (o) => { outcomes = [...outcomes, o]; });
    await flushMicrotasks();
    expect([env.audio.plays, env.audio.src.startsWith('blob:'), env.sources.length]).toEqual([1, true, 0]);
    env.audio.onended?.();
    expect([states, outcomes]).toEqual([['loading', 'playing', 'idle'], ['completed']]);
  });

  it('SAVED: stopping a saved line pauses the shared audio element at once', { meta: { guards: ['R299.1'] } }, async () => {
    vi.useFakeTimers();
    const env = setupEnv();
    const s = makeControlledStream();
    s.send(new Uint8Array([...header24k(24_000), ...new Uint8Array(24_000)])); s.close();
    stubStreamFetch(s.body, 'hit');
    const { readAloud } = await import('./playback');
    let states: string[] = []; let outcomes: string[] = [];
    readAloud('saved', 'zh', 'doubao', () => undefined, () => undefined, (st) => { states = [...states, st]; }, (o) => { outcomes = [...outcomes, o]; });
    await flushMicrotasks();
    const lateEnded = env.audio.onended;
    expect([env.audio.plays, env.audio.playing, env.audio.pauses, typeof lateEnded, states]).toEqual([1, true, 0, 'function', ['loading', 'playing']]);
    readAloud('', 'zh', 'doubao', () => undefined, () => undefined);
    expect([env.audio.pauses, env.audio.pausedWhilePlaying, env.audio.playing]).toEqual([1, [true], false]);
    expect([states, outcomes, env.sessionType()]).toEqual([['loading', 'playing', 'idle'], ['cancelled'], 'auto']);
    lateEnded?.();
    expect([states, outcomes, env.sessionType()]).toEqual([['loading', 'playing', 'idle'], ['cancelled'], 'auto']);
  });
});
