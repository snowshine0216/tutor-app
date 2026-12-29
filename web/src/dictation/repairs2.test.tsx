import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openMic } from '../audio/mic';
import { createDictationStore, type DictationDeps, type DictationTarget } from './store';
import { IDLE_DICTATION } from './store-types';
import { VoiceBox } from './VoiceBox';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const DAY = '2026-12-28';
const NOTE: DictationTarget = { kind: 'note', day: DAY, taskId: 'old-id' };
const DIARY: DictationTarget = { kind: 'diary', day: DAY };
const noop = () => undefined;
const boxActions = { start: noop, stop: noop, edit: noop, toggleVersion: noop, again: noop, drop: noop, applyInsert: noop };

const makeHarness = (overrides: Partial<DictationDeps> = {}) => {
  let onFrame: ((f: Int16Array) => void) | undefined;
  const counts = { stops: 0 };
  const openMicMock = vi.fn(async (cb: (f: Int16Array) => void) => {
    onFrame = cb;
    return { stop: () => { counts.stops += 1; onFrame = undefined; } };
  });
  const post = vi.fn(async () => ({ heard: '说完的话', text: '说完的话', corrected: false }));
  const store = createDictationStore({ openMic: openMicMock, post, stopSpeech: noop, ...overrides });
  return { store, post, counts, feed: (frame: Int16Array) => onFrame?.(frame) };
};

const checkMicCancelDuringInit = async () => {
  const trackStop = vi.fn();
  const addModule = deferred<void>();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: trackStop }] })) } });
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:test', revokeObjectURL: noop });
  const ctx = { sampleRate: 16_000, audioWorklet: { addModule: () => addModule.promise } } as unknown as AudioContext;
  const ctrl = new AbortController();
  const p = openMic(ctx, noop, noop, ctrl.signal);
  await flush(); ctrl.abort();
  await expect(p).rejects.toThrow();
  expect(trackStop).toHaveBeenCalledTimes(1);
  addModule.resolve();
};

const checkMicInitTimeout = async () => {
  const storeCtrl: { aborted?: boolean } = {};
  const store = createDictationStore({
    openMic: (_cb, signal) => new Promise(() => { signal?.addEventListener('abort', () => { storeCtrl.aborted = true; }); }),
    post: vi.fn(), stopSpeech: noop,
  });
  store.start(DIARY);
  await vi.advanceTimersByTimeAsync(9_999);
  expect(store.snapshot().phase).toBe('opening');
  await vi.advanceTimersByTimeAsync(1);
  expect(store.snapshot().phase).toBe('error');
  expect(storeCtrl.aborted).toBe(true);
};

const fakeWorkletCtx = () => ({
  sampleRate: 16_000, destination: {},
  audioWorklet: { addModule: async () => undefined },
  createMediaStreamSource: () => ({ connect: noop, disconnect: noop }),
} as unknown as AudioContext);

const checkMicFrameCallback = async () => {
  let onMsg: ((e: { data: Float32Array }) => void) | null = null;
  class FakeNode {
    port = { set onmessage(fn: typeof onMsg) { onMsg = fn; }, get onmessage() { return onMsg; } };
    connect() {}
    disconnect() {}
  }
  vi.stubGlobal('AudioWorkletNode', FakeNode);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: noop }] }) } });
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:t', revokeObjectURL: noop });
  const seen: Int16Array[] = [];
  const mic = await openMic(fakeWorkletCtx(), (f) => seen.push(f), noop);
  expect(onMsg).toBeTypeOf('function');
  onMsg!({ data: new Float32Array(320).map((_, i) => (i % 2 === 0 ? 0.5 : -0.5)) });
  expect(seen.length).toBeGreaterThan(0);
  expect(seen[0]!.some((v) => Math.abs(v) > 10_000)).toBe(true);
  mic.stop();
};

describe('T164 review2 dictation and mic repairs', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('keeps the new task id when renamed while waiting for the speech reply (B6)', { meta: { guards: ['R392.34'] } }, async () => {
    const req = deferred<{ heard: string; text: string; corrected: boolean }>();
    const h = makeHarness({ post: () => req.promise });
    h.store.start(NOTE); await flush(); h.feed(new Int16Array(8000)); h.store.stop(); await flush();
    expect(h.store.snapshot().phase).toBe('waiting');
    h.store.retargetTask('old-id', 'new-id', DAY, 'day');
    expect(h.store.snapshot().target).toEqual({ kind: 'note', day: DAY, taskId: 'new-id' });
    req.resolve({ heard: '说完的话', text: '说完的话', corrected: false });
    await flush();
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', target: { kind: 'note', day: DAY, taskId: 'new-id' } });
  });

  it('stops track immediately when cancelled during openMic setup and times out after 10s (B11)', { meta: { guards: ['R392.36'] } }, async () => {
    vi.useFakeTimers();
    await checkMicCancelDuringInit();
    await checkMicInitTimeout();
  });

  it('says 去掉了重复的字。 when correction only removed words (item 11)', { meta: { guards: ['R392.39'] } }, () => {
    const html = renderToStaticMarkup(<VoiceBox target={DIARY} actions={boxActions} insert={() => 'ok'}
      state={{ ...IDLE_DICTATION, phase: 'result', target: DIARY, heard: '我我我想吃', fixed: '我想吃', corrected: true, version: 'fixed', text: '我想吃', edits: { fixed: '我想吃', heard: '我我我想吃' } }} />);
    expect(html).toContain('去掉了重复的字。');
    expect(html).not.toContain('改好的字用黄色标出来了');
    expect(html).not.toContain('<mark');
  });

  it('still records at 1:59 and auto-stops at 2:00', { meta: { guards: ['R392.41'] } }, async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    h.store.start(DIARY); await flush();
    h.feed(new Int16Array(8000));
    await vi.advanceTimersByTimeAsync(119_000);
    expect(h.store.snapshot().phase).toBe('listening');
    expect(h.counts.stops).toBe(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.counts.stops).toBe(1);
    expect(h.store.snapshot().autoStopped).toBe(true);
  });

  it('preserves nonzero PCM samples through openMic worklet frame callback', { meta: { guards: ['R392.42'] } }, () => checkMicFrameCallback());
});
