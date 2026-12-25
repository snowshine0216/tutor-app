import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeReader, type ReaderDeps, type ReadResponse, type StreamPlayer } from './reader';
import { drainTimeoutMs } from './stream-read';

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

type Item = Uint8Array | 'done' | Error;
type Waiter = { res: (v: { done: true } | { done: false; value: Uint8Array }) => void; rej: (e: Error) => void };
const settle = (it: Item, w: Waiter) => (it instanceof Error ? w.rej(it) : w.res(it === 'done' ? { done: true } : { done: false, value: it }));

const makeQueue = () => {
  let items: Item[] = []; let pending: Waiter[] = [];
  const enqueue = (it: Item) => {
    if (pending.length) { const [w, ...rest] = pending; pending = rest; settle(it, w); return; }
    items = [...items, it];
  };
  const read: Extract<ReadResponse, { kind: 'stream' }>['read'] = () => new Promise((res, rej) => {
    if (items.length) { const [it, ...rest] = items; items = rest; settle(it, { res, rej }); return; }
    pending = [...pending, { res, rej }];
  });
  return { res: { kind: 'stream' as const, read, cancel: () => undefined }, push: enqueue, close: () => enqueue('done'), fail: enqueue };
};

const makePlayerSpy = (remaining = 0) => {
  const played: number[] = []; let stopped = false; let finished = false; let drain: (() => void) | null = null;
  const make = (_r: number, onEnd: () => void, _onErr: () => void): StreamPlayer => {
    drain = onEnd;
    return { isAudioRunning: () => true, play: (p) => { played.push(p.byteLength); }, finish: () => { finished = true; }, stop: () => { stopped = true; }, remainingSeconds: () => remaining };
  };
  return { make, played, stopped: () => stopped, finished: () => finished, drain: () => drain?.() };
};

const depsOf = (res: ReadResponse, make: ReaderDeps['createStreamPlayer'], over: Partial<ReaderDeps> = {}): ReaderDeps => ({
  fetchStream: async () => res, createStreamPlayer: make, prepareAudio: () => undefined,
  audioSession: { enter: () => undefined, restore: () => undefined },
  play: (_b, onEnd) => ({ stop: onEnd }), browser: (_t, _l, onStart, onEnd) => { onStart(); return { stop: onEnd }; }, ...over,
});

afterEach(() => { vi.useRealTimers(); });

describe('makeReader edge cases (frozen clock, 200 ms blocks, sync/async browser errors)', () => {
  it('computes drainTimeoutMs as remaining audio plus 5 s grace', () => {
    expect([drainTimeoutMs(0), drainTimeoutMs(-1), drainTimeoutMs(2.1)]).toEqual([5000, 5000, 7100]);
  });

  it('FAIL: frozen player clock after response ends errors after remaining audio + 5 s', async () => {
    vi.useFakeTimers();
    const q = makeQueue(); const mp = makePlayerSpy(2); const outcomes: string[] = [];
    makeReader(depsOf(q.res, mp.make))('freeze', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(24_000)])); q.close();
    await vi.advanceTimersByTimeAsync(6_999);
    expect(outcomes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect([outcomes, mp.stopped()]).toEqual([['error'], true]);
  });

  it('START: joins 100 small 20 ms chunks into at most 10 play calls preserving all samples', async () => {
    const q = makeQueue(); const mp = makePlayerSpy(); const outcomes: string[] = [];
    makeReader(depsOf(q.res, mp.make))('smooth', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    q.push(header24k());
    for (let i = 0; i < 100; i += 1) q.push(new Uint8Array(960));
    q.close();
    await vi.waitFor(() => expect(mp.finished()).toBe(true));
    expect(mp.played.length).toBeLessThanOrEqual(10);
    expect([mp.played[0] >= 24_000, mp.played.reduce((a, b) => a + b, 0)]).toEqual([true, 96_000]);
    mp.drain();
    expect(outcomes).toEqual(['completed']);
  });

  it('FAIL: synchronous browser failure does not arm 5 s timer and notifies no-sound once', async () => {
    vi.useFakeTimers();
    const q = makeQueue(); const mp = makePlayerSpy();
    const events: string[] = []; let stopped = 0;
    const d = depsOf(q.res, mp.make, { browser: (_t, _l, _s, _e, onErr) => { onErr?.(); return { stop: () => { stopped += 1; } }; }, onNoSound: () => events.push('noSound') });
    const read = makeReader(d);
    read('none', 'zh', 'browser', () => undefined, () => events.push('end'), () => undefined, (o) => events.push(o));
    expect(events).toEqual(['noSound', 'end', 'error']);
    read('', 'zh', 'browser', () => undefined, () => undefined);
    await vi.advanceTimersByTimeAsync(5_000);
    expect([stopped, events]).toEqual([0, ['noSound', 'end', 'error']]);
  });

  it('FAIL: async browser error before start notifies no-sound; cancelled line shows no message', async () => {
    const q = makeQueue(); const mp = makePlayerSpy();
    const noSound: string[] = []; let fail: (() => void) | undefined;
    const d = depsOf(q.res, mp.make, { browser: (_t, lang, _s, _e, onErr) => { fail = onErr; return { stop: () => { if (lang === 'en') onErr?.(); } }; }, onNoSound: (lang) => noSound.push(lang) });
    const read = makeReader(d);
    read('async-err', 'zh', 'browser', () => undefined, () => undefined);
    fail?.();
    read('cancel-me', 'en', 'browser', () => undefined, () => undefined);
    read('', 'en', 'browser', () => undefined, () => undefined);
    expect(noSound).toEqual(['zh']);
  });

  it('FAIL: no reply within 20 s falls back to browser voice', async () => {
    vi.useFakeTimers();
    const mp = makePlayerSpy(); let aborted = false; let browserCalls = 0;
    const d = depsOf(makeQueue().res, mp.make, {
      fetchStream: (_t, signal) => new Promise(() => { signal?.addEventListener('abort', () => { aborted = true; }); }),
      browser: (_t, _l, onStart, onEnd) => { browserCalls += 1; onStart(); return { stop: onEnd }; },
    });
    makeReader(d)('hang', 'zh', 'doubao', () => undefined, () => undefined);
    await vi.advanceTimersByTimeAsync(19_999);
    expect([aborted, browserCalls]).toEqual([false, 0]);
    await vi.advanceTimersByTimeAsync(1);
    expect([aborted, browserCalls]).toEqual([true, 1]);
  });

  it('FAIL: read error after audio started stops player, reports error, never calls browser voice', async () => {
    const q = makeQueue(); const mp = makePlayerSpy();
    let browserCalls = 0; const outcomes: string[] = [];
    const d = depsOf(q.res, mp.make, { browser: () => { browserCalls += 1; return { stop: () => undefined }; } });
    makeReader(d)('drop', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(24_000)]));
    await vi.waitFor(() => expect(mp.played.length).toBe(1));
    q.fail(new Error('network reset'));
    await vi.waitFor(() => expect(outcomes).toEqual(['error']));
    expect([mp.stopped(), browserCalls]).toEqual([true, 0]);
  });

  it('STOP: replacing a line clears the old line timers so they never affect the new line', async () => {
    vi.useFakeTimers();
    const mp = makePlayerSpy(); let browserCalls = 0; const outcomes: string[] = [];
    const d = depsOf(makeQueue().res, mp.make, {
      fetchStream: () => new Promise(() => undefined),
      browser: () => { browserCalls += 1; return { stop: () => undefined }; },
    });
    const read = makeReader(d);
    read('old', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(`old:${o}`));
    await vi.advanceTimersByTimeAsync(10_000);
    read('new', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => outcomes.push(`new:${o}`));
    await vi.advanceTimersByTimeAsync(10_000);
    expect([browserCalls, outcomes]).toEqual([0, ['old:cancelled']]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(browserCalls).toBe(1);
    read('', 'zh', 'doubao', () => undefined, () => undefined);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('FAIL: shared audio refusal on saved clip or iPad fallback shows no-sound and frees button; cancel shows none', async () => {
    const events: string[] = [];
    const dBlob = depsOf(makeQueue().res, makePlayerSpy().make, {
      fetchStream: async () => ({ kind: 'blob', blob: new Blob(['wav']) }),
      play: (_b, _e, onErr) => { onErr?.(); return { stop: () => undefined }; },
      onNoSound: () => events.push('noSound'),
    });
    makeReader(dBlob)('saved', 'zh', 'doubao', () => undefined, () => undefined, (s) => events.push(s), (o) => events.push(o));
    await vi.waitFor(() => expect(events).toContain('error'));
    expect(events).toEqual(['loading', 'playing', 'noSound', 'idle', 'error']);
    events.length = 0;
    const q = makeQueue();
    const makeOff = (): StreamPlayer => ({ isAudioRunning: () => false, play: () => undefined, finish: () => undefined, stop: () => undefined });
    makeReader(depsOf(q.res, makeOff, { play: (_b, _e, onErr) => { setTimeout(() => onErr?.(), 0); return { stop: () => onErr?.() }; }, onNoSound: () => events.push('noSound') }))('ipad', 'zh', 'doubao', () => undefined, () => undefined, () => undefined, (o) => events.push(o));
    q.push(new Uint8Array([...header24k(), ...new Uint8Array(4800)])); q.close();
    await vi.waitFor(() => expect(events).toEqual(['noSound', 'error']));
  });

  it('STOP: cancelling a saved clip whose stop() fires onError shows no no-sound message', async () => {
    const noSound: string[] = [];
    const d = depsOf(makeQueue().res, makePlayerSpy().make, {
      fetchStream: async () => ({ kind: 'blob', blob: new Blob(['wav']) }),
      play: (_b, _e, onErr) => ({ stop: () => onErr?.() }),
      onNoSound: (l) => noSound.push(l),
    });
    const read = makeReader(d);
    read('cached', 'zh', 'doubao', () => undefined, () => undefined);
    await Promise.resolve(); await Promise.resolve();
    read('', 'zh', 'doubao', () => undefined, () => undefined);
    expect(noSound).toEqual([]);
  });
});
