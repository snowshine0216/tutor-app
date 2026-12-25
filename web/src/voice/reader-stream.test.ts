import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeReader, type ReaderDeps, type ReadResponse, type StreamPlayer } from './reader';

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

type Queue = {
  res: ReadResponse;
  push: (value: Uint8Array) => void;
  close: () => void;
  fail: (e: Error) => void;
  cancelled: () => boolean;
};

type Item = Uint8Array | 'done' | Error;
type Waiter = { res: (v: { done: true } | { done: false; value: Uint8Array }) => void; rej: (e: Error) => void };
const settle = (it: Item, w: Waiter) => (it instanceof Error ? w.rej(it) : w.res(it === 'done' ? { done: true } : { done: false, value: it }));

const makeQueue = (): Queue => {
  let items: Item[] = [];
  let pending: Waiter[] = [];
  let cancelled = false;
  const enqueue = (it: Item) => {
    if (pending.length) { const [w, ...rest] = pending; pending = rest; settle(it, w); return; }
    items = [...items, it];
  };
  const read: Extract<ReadResponse, { kind: 'stream' }>['read'] = () => new Promise((res, rej) => {
    if (items.length) { const [it, ...rest] = items; items = rest; settle(it, { res, rej }); return; }
    pending = [...pending, { res, rej }];
  });
  return { res: { kind: 'stream', read, cancel: () => { cancelled = true; } }, push: enqueue, close: () => enqueue('done'), fail: enqueue, cancelled: () => cancelled };
};

const makeMockPlayer = (running = true) => {
  const played: number[] = [];
  let stopped = false;
  let drain: (() => void) | null = null;
  let finished = false;
  const make = (_rate: number, onEnd: () => void, _onError: () => void): StreamPlayer => {
    drain = onEnd;
    return {
      isAudioRunning: () => running,
      play: (pcm) => { played.push(pcm.byteLength); },
      finish: () => { finished = true; },
      stop: () => { stopped = true; },
    };
  };
  return { make, played, drain: () => drain?.(), stopped: () => stopped, finished: () => finished };
};

const baseDeps = (q: Queue, mp: ReturnType<typeof makeMockPlayer>, over: Partial<ReaderDeps> = {}): ReaderDeps => ({
  fetchStream: async () => q.res,
  createStreamPlayer: mp.make,
  prepareAudio: () => undefined,
  audioSession: { enter: () => undefined, restore: () => undefined },
  play: (_b, onEnd) => ({ stop: onEnd }),
  browser: (_t, _l, onStart, onEnd) => { onStart(); return { stop: onEnd }; },
  ...over,
});

afterEach(() => { vi.useRealTimers(); });

describe('makeReader streaming (START, LONG, FAIL, STOP, iPad)', () => {
  it('START: buffers ~0.5 s, plays before response ends, and waits for player drain to end', { meta: { guards: ['R298.3'] } }, async () => {
    const q = makeQueue(); const mp = makeMockPlayer();
    const states: string[] = []; const outcomes: string[] = [];
    const read = makeReader(baseDeps(q, mp));
    read('hi', 'en', 'doubao', () => undefined, () => undefined, (s) => states.push(s), (o) => outcomes.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(12_000)]));
    await Promise.resolve(); await Promise.resolve();
    expect(states).toEqual(['loading']);
    q.push(new Uint8Array(12_000));
    await vi.waitFor(() => expect(states).toEqual(['loading', 'playing']));
    expect([mp.finished(), outcomes]).toEqual([false, []]);
    q.close();
    await vi.waitFor(() => expect(mp.finished()).toBe(true));
    expect(outcomes).toEqual([]);
    mp.drain();
    expect([states, outcomes]).toEqual([['loading', 'playing', 'idle'], ['completed']]);
  });

  it('LONG: plays past 20 s while chunks arrive; 12 s silence errors without browser fallback', { meta: { guards: ['R298.4'] } }, async () => {
    vi.useFakeTimers();
    const q = makeQueue(); const mp = makeMockPlayer();
    let browserCalled = false; const outcomes: string[] = [];
    const d = baseDeps(q, mp, { browser: () => { browserCalled = true; return { stop: () => undefined }; } });
    makeReader(d)('long', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(24_000)]));
    await vi.advanceTimersByTimeAsync(11_000);
    q.push(new Uint8Array(4800));
    await vi.advanceTimersByTimeAsync(11_000);
    q.push(new Uint8Array(4800));
    await vi.advanceTimersByTimeAsync(11_000);
    expect(outcomes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect([outcomes, browserCalled, mp.stopped()]).toEqual([['error'], false, true]);
  });

  it('FAIL: HTTP 200 non-WAV reports error without browser fallback or completed', async () => {
    const q = makeQueue(); const mp = makeMockPlayer();
    let browserCalled = false; const outcomes: string[] = [];
    const d = baseDeps(q, mp, { browser: () => { browserCalled = true; return { stop: () => undefined }; } });
    makeReader(d)('bad', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    q.push(new TextEncoder().encode('not-a-valid-wav-payload'));
    await vi.waitFor(() => expect(outcomes).toEqual(['error']));
    expect(browserCalled).toBe(false);
  });

  it('FAIL: browser voice silent for 5 s ends with error, frees button and notifies no-sound', { meta: { guards: ['R298.5'] } }, async () => {
    vi.useFakeTimers();
    const q = makeQueue(); const mp = makeMockPlayer();
    const states: string[] = []; const outcomes: string[] = []; const noSound: string[] = [];
    const d = baseDeps(q, mp, { browser: () => ({ stop: () => undefined }), onNoSound: (lang) => noSound.push(lang) });
    makeReader(d)('stuck', 'zh', 'browser', () => undefined, () => undefined, (s) => states.push(s), (o) => outcomes.push(o));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(outcomes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect([states, outcomes, noSound]).toEqual([['loading', 'idle'], ['error'], ['zh']]);
  });

  it('STOP: stop silences active stream, ignores late audio and restores audioSession', async () => {
    const q = makeQueue(); const mp = makeMockPlayer();
    const events: string[] = []; const outcomes: string[] = [];
    const d = baseDeps(q, mp, { audioSession: { enter: () => events.push('enter'), restore: () => events.push('restore') } });
    const read = makeReader(d);
    read('old', 'zh', 'doubao', () => events.push('start'), () => events.push('end'), () => undefined, (o) => outcomes.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(24_000)]));
    await vi.waitFor(() => expect(events).toContain('start'));
    read('', 'zh', 'doubao', () => undefined, () => undefined);
    const countBefore = mp.played.length;
    q.push(new Uint8Array(48_000));
    await new Promise((r) => setTimeout(r, 10));
    expect([mp.stopped(), mp.played.length, outcomes]).toEqual([true, countBefore, ['cancelled']]);
    expect(events.slice(0, 4)).toEqual(['enter', 'start', 'restore', 'end']);
  });

  it('STOP: stopping a blob player whose stop() invokes onEnd reports cancelled, never completed', async () => {
    const q = makeQueue(); const mp = makeMockPlayer();
    const outcomes: string[] = [];
    const d = baseDeps(q, mp, {
      fetchStream: async () => ({ kind: 'blob', blob: new Blob(['ok']) }),
      play: (_b, onEnd) => ({ stop: onEnd }),
    });
    const read = makeReader(d);
    read('cached', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    await vi.waitFor(() => expect(outcomes).toEqual([]));
    read('', 'zh', 'doubao', () => undefined, () => undefined);
    expect(outcomes).toEqual(['cancelled']);
  });

  it('iPad: when audio context is not running, collects PCM and plays via shared audio element', async () => {
    const q = makeQueue(); const mp = makeMockPlayer(false);
    let blobBytes = 0; const outcomes: string[] = [];
    const d = baseDeps(q, mp, { play: (b, onEnd) => { blobBytes = b.size; onEnd(); return { stop: () => undefined }; } });
    makeReader(d)('ipad', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(4800)]));
    q.close();
    await vi.waitFor(() => expect(outcomes).toEqual(['completed']));
    expect([blobBytes, mp.played.length]).toEqual([44 + 4800, 0]);
  });
});
