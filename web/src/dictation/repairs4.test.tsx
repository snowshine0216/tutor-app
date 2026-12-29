import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { createTodayStore } from '../today/store';
import { task } from '../today/fixtures.test-helper';
import { ERROR_TEXT } from './api';
import { createDictationStore, type DictationTarget } from './store';
import { DiaryVoice, DictationProvider } from './useDictation';

const keptStore = vi.hoisted(() => ({ current: null as ReturnType<typeof createDictationStore> | null }));
vi.mock('../tutor', () => ({ useTutor: () => ({ stopSpeech: () => undefined }) }));
vi.mock('../keep', () => ({
  useKept: <T,>(key: string, init: T) => [key === 'today-dictation' && keptStore.current ? keptStore.current : init, () => undefined],
}));

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const DAY = '2026-12-28';
const DIARY: DictationTarget = { kind: 'diary', day: DAY };

type MicCall = { d: Deferred<{ stop: () => void }>; signal?: AbortSignal; feed: (f: Int16Array) => void };
const makeStore = () => {
  const calls: MicCall[] = [];
  const store = createDictationStore({
    openMic: (cb, signal) => {
      const d = deferred<{ stop: () => void }>();
      calls.push({ d, signal, feed: cb });
      return d.promise;
    },
    post: async () => ({ heard: '原话', text: '原话', corrected: false }),
    stopSpeech: () => undefined,
  });
  return { store, calls };
};

const reachEditedResultAndRetry = async () => {
  const h = makeStore();
  h.store.start(DIARY);
  h.calls[0]!.d.resolve({ stop: () => undefined });
  await flush();
  h.calls[0]!.feed(new Int16Array(8000));
  h.store.stop();
  await flush();
  h.store.edit('改好的日记');
  h.store.again();
  return h;
};

const assertPreserved = (store: ReturnType<typeof createDictationStore>) => {
  expect(store.snapshot().phase).toBe('result');
  expect(store.snapshot().text).toBe('改好的日记');
  expect(store.snapshot().notice).toBe(ERROR_TEXT.micDenied);
};

const checkSecondTimeoutAfterLateReject = async () => {
  const h = makeStore();
  h.store.start(DIARY); h.store.stop(); h.store.start(DIARY);
  h.calls[0]!.d.reject(new Error('late reject')); await flush();
  await vi.advanceTimersByTimeAsync(9_999);
  expect(h.store.snapshot().phase).toBe('opening');
  expect(h.calls[1]!.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(h.store.snapshot().phase).toBe('error');
  expect(h.calls[1]!.signal?.aborted).toBe(true);
};

const checkSecondCancelAfterLateOpen = async () => {
  const h = makeStore();
  const stops = { first: 0, second: 0 };
  h.store.start(DIARY); h.store.stop(); h.store.start(DIARY);
  h.calls[0]!.d.resolve({ stop: () => { stops.first += 1; } }); await flush();
  expect(stops.first).toBe(1);
  h.store.stop();
  expect(h.calls[1]!.signal?.aborted).toBe(true);
  expect(h.store.snapshot().phase).toBe('idle');
  h.calls[1]!.d.resolve({ stop: () => { stops.second += 1; } }); await flush();
  expect(stops.second).toBe(1);
};

const checkSecondTimeoutAfterLateOpen = async () => {
  const h = makeStore();
  let firstStops = 0;
  h.store.start(DIARY); h.store.stop(); h.store.start(DIARY);
  h.calls[0]!.d.resolve({ stop: () => { firstStops += 1; } }); await flush();
  expect(firstStops).toBe(1);
  await vi.advanceTimersByTimeAsync(9_999);
  expect(h.store.snapshot().phase).toBe('opening');
  await vi.advanceTimersByTimeAsync(1);
  expect(h.store.snapshot().phase).toBe('error');
  expect(h.calls[1]!.signal?.aborted).toBe(true);
};

const renderDiaryVoicePage = async (dict: ReturnType<typeof createDictationStore>) => {
  keptStore.current = dict;
  const todayStore = createTodayStore({ get: async () => ({ days: [{ day: DAY, tasks: [task] }] }), put: async (_i, _d, p) => ({ ...task, ...p }) }, DAY);
  const diaryStore = createDiaryStore({ get: async () => ({ days: [] }), put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, DAY);
  diaryStore.show(DAY); await flush();
  return renderToStaticMarkup(
    <DictationProvider day={DAY} today={{ store: todayStore, state: todayStore.snapshot() }} diary={{ store: diaryStore, state: diaryStore.snapshot() }} onGoTo={() => undefined}>
      <DiaryVoice day={DAY} />
    </DictationProvider>,
  );
};

describe('T164 dictation timeout and late settlement repairs', () => {
  beforeEach(() => { keptStore.current = null; });
  afterEach(() => { vi.useRealTimers(); });

  it('keeps edited text and error when 重说 setup times out and then rejects (1a)', { meta: { guards: ['R392.45'] } }, async () => {
    vi.useFakeTimers();
    const h = await reachEditedResultAndRetry();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.calls[1]!.signal?.aborted).toBe(true);
    h.calls[1]!.d.reject(new DOMException('aborted', 'AbortError'));
    await flush();
    assertPreserved(h.store);
  });

  it('stops late mic and keeps edited text when 重说 setup times out and then opens (1b)', { meta: { guards: ['R392.46'] } }, async () => {
    vi.useFakeTimers();
    const h = await reachEditedResultAndRetry();
    let lateStops = 0;
    await vi.advanceTimersByTimeAsync(10_000);
    h.calls[1]!.d.resolve({ stop: () => { lateStops += 1; } });
    await flush();
    expect(lateStops).toBe(1);
    assertPreserved(h.store);
  });

  it('keeps the second setup timeout and abort signal when the first setup settles late (1c)', { meta: { guards: ['R392.47'] } }, async () => {
    vi.useFakeTimers();
    await checkSecondTimeoutAfterLateReject();
    await checkSecondTimeoutAfterLateOpen();
    await checkSecondCancelAfterLateOpen();
  });

  it('renders the edited text box through the real page component after timeout reject (1d)', { meta: { guards: ['R392.48'] } }, async () => {
    vi.useFakeTimers();
    const h = await reachEditedResultAndRetry();
    await vi.advanceTimersByTimeAsync(10_000);
    h.calls[1]!.d.reject(new DOMException('aborted', 'AbortError'));
    await flush();
    const html = await renderDiaryVoicePage(h.store);
    expect(html).toContain('<textarea');
    expect(html).toContain('可以自己再改');
    expect(html).toContain('改好的日记');
    expect(html).toContain(ERROR_TEXT.micDenied);
  });
});
