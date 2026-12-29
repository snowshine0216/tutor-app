import { afterEach, describe, expect, it, vi } from 'vitest';
import { DictationHttpError, ERROR_TEXT } from './api';
import { createDictationStore, type DictationDeps, type DictationTarget } from './store';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

const DIARY: DictationTarget = { kind: 'diary', day: '2026-12-28' };
const OTHER_DIARY: DictationTarget = { kind: 'diary', day: '2026-12-29' };
const NOTE: DictationTarget = { kind: 'note', day: '2026-12-28', taskId: 't1' };
const NOTE2: DictationTarget = { kind: 'note', day: '2026-12-28', taskId: 't2' };

const makeHarness = (overrides: Partial<DictationDeps> = {}) => {
  const counts = { active: 0, stops: 0, posts: 0 };
  let onFrame: ((f: Int16Array) => void) | undefined;
  const openMic = vi.fn(async (cb: (f: Int16Array) => void) => {
    counts.active += 1; onFrame = cb;
    return { stop: () => { counts.active -= 1; counts.stops += 1; onFrame = undefined; } };
  });
  const post = vi.fn(async () => { counts.posts += 1; return { heard: '第一段', text: '第一段', corrected: false }; });
  const store = createDictationStore({ openMic, post, stopSpeech: vi.fn(), ...overrides });
  return { store, openMic, post, feed: (n: number) => onFrame?.(new Int16Array(n)), counts };
};

describe('F164 dictation repairs', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('asks before replacing an unused result and keeps old result when 重说 fails', { meta: { guards: ['R392.13'] } }, async () => {
    const h = makeHarness();
    h.store.start(DIARY); await flush(); h.feed(8000); h.store.stop(); await flush();
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', text: '第一段', target: DIARY });

    h.store.start(NOTE);
    expect(h.openMic).toHaveBeenCalledTimes(1);
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', text: '第一段', target: DIARY, pendingSwitch: NOTE });
    h.store.cancelSwitch();
    expect(h.store.snapshot().pendingSwitch).toBeUndefined();

    h.store.start(OTHER_DIARY);
    expect(h.openMic).toHaveBeenCalledTimes(1);
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', text: '第一段', target: DIARY, pendingSwitch: OTHER_DIARY });

    h.post.mockRejectedValueOnce(new DictationHttpError(502, 'speech_failed'));
    h.store.again(); await flush(); h.feed(8000); h.store.stop(); await flush();
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', text: '第一段', target: DIARY, notice: ERROR_TEXT.failed });
  });

  it('follows a task rename after parent edit for waiting results', { meta: { guards: ['R392.14'] } }, async () => {
    const h = makeHarness();
    h.store.start(NOTE); await flush(); h.feed(8000); h.store.stop(); await flush();
    h.store.retargetTask('t1', 't1-new', '2026-12-28', 'day');
    expect(h.store.snapshot().target).toEqual({ kind: 'note', day: '2026-12-28', taskId: 't1-new' });
    h.store.retargetTask('t1-new', 't1-other', '2026-12-29', 'day');
    expect(h.store.snapshot().target).toEqual({ kind: 'note', day: '2026-12-28', taskId: 't1-new' });
    h.store.retargetTask('t1-new', 't1-onward', '2026-12-27', 'onward');
    expect(h.store.snapshot().target).toEqual({ kind: 'note', day: '2026-12-28', taskId: 't1-onward' });
  });

  it('shows 正在打开麦克风… and delays listening and clock until openMic resolves', { meta: { guards: ['R392.17'] } }, async () => {
    vi.useFakeTimers();
    const micReady = deferred<{ stop: () => void }>();
    const openMic = vi.fn(() => micReady.promise);
    const stop = vi.fn();
    const store = createDictationStore({ openMic, post: vi.fn(), stopSpeech: vi.fn() });
    store.start(DIARY);
    expect(store.snapshot()).toMatchObject({ phase: 'opening', elapsedSec: 0 });
    vi.advanceTimersByTime(5000);
    expect(store.snapshot()).toMatchObject({ phase: 'opening', elapsedSec: 0 });
    micReady.resolve({ stop });
    await flush();
    expect(store.snapshot()).toMatchObject({ phase: 'listening', elapsedSec: 0 });
    vi.advanceTimersByTime(2000);
    expect(store.snapshot()).toMatchObject({ phase: 'listening', elapsedSec: 2 });
    store.leave();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('stops mic immediately if permission arrives after stop or leave', { meta: { guards: ['R392.16'] } }, async () => {
    const micReady = deferred<{ stop: () => void }>();
    const stop = vi.fn();
    const store = createDictationStore({ openMic: () => micReady.promise, post: vi.fn(), stopSpeech: vi.fn() });
    store.start(NOTE2);
    expect(store.snapshot().phase).toBe('opening');
    store.leave();
    expect(store.snapshot().phase).toBe('idle');
    micReady.resolve({ stop });
    await flush();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(store.snapshot().phase).toBe('idle');
  });

  it('ignores a late answer from a dropped recording and preserves nothing lost', { meta: { guards: ['R392.18'] } }, async () => {
    const req = deferred<{ heard: string; text: string; corrected: boolean }>();
    const h = makeHarness({ post: () => req.promise });
    h.store.start(DIARY); await flush(); h.feed(8000); h.store.stop(); await flush();
    expect(h.store.snapshot().phase).toBe('waiting');
    h.store.drop();
    req.resolve({ heard: '迟到的字', text: '迟到的字', corrected: false });
    await flush();
    expect(h.store.snapshot()).toMatchObject({ phase: 'idle', text: '', target: null });
  });
});
