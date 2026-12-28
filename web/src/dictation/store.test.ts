import { afterEach, describe, expect, it, vi } from 'vitest';
import { DictationHttpError, ERROR_TEXT } from './api';
import { createDictationStore, type DictationDeps, type DictationTarget } from './store';

const DIARY: DictationTarget = { kind: 'diary', day: '2026-12-28' };
const NOTE: DictationTarget = { kind: 'note', day: '2026-12-28', taskId: 't1' };
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };
const rng = (seed: number) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x1_0000_0000; }; };

const makeHarness = (overrides: Partial<DictationDeps> = {}) => {
  const counts = { active: 0, maxActive: 0, stops: 0, posts: 0 };
  let onFrame: ((f: Int16Array) => void) | undefined;
  const openMic = vi.fn(async (cb: (f: Int16Array) => void) => {
    counts.active += 1; counts.maxActive = Math.max(counts.maxActive, counts.active); onFrame = cb;
    return { stop: () => { counts.active -= 1; counts.stops += 1; onFrame = undefined; } };
  });
  const post = vi.fn(async () => { counts.posts += 1; return { heard: '去公圆', text: '去公园', corrected: true }; });
  const stopSpeech = vi.fn();
  const store = createDictationStore({ openMic, post, stopSpeech, ...overrides });
  return { store, openMic, post, stopSpeech, feed: (n: number) => onFrame?.(new Int16Array(n)), counts };
};

const runStop = async (h: ReturnType<typeof makeHarness>, samples = 8000) => {
  h.store.start(DIARY); await flush();
  h.feed(samples); h.store.stop(); await flush();
  return h.store.snapshot();
};

const randomStep = (h: ReturnType<typeof makeHarness>, rand: () => number, i: number) => {
  const r = rand();
  if (r < 0.2) h.store.start(rand() < 0.5 ? DIARY : NOTE);
  else if (r < 0.35) h.feed(6000);
  else if (r < 0.5) h.store.stop();
  else if (r < 0.6) h.store.edit('改' + i);
  else if (r < 0.7) h.store.toggleVersion();
  else if (r < 0.8) h.store.leave();
  else if (r < 0.9) h.store.again();
  else h.store.drop();
};

const runRandomSeed = async (seed: number) => {
  const rand = rng(seed);
  const h = makeHarness({
    post: async () => {
      if (rand() < 0.25) throw new DictationHttpError(502, 'speech_failed');
      return { heard: '甲', text: '乙', corrected: rand() < 0.5 };
    },
  });
  for (let i = 0; i < 12; i += 1) { randomStep(h, rand, i); await flush(); }
  h.store.leave(); await flush();
  expect(h.counts.maxActive, `seed=${seed}`).toBeLessThanOrEqual(1);
  expect(h.counts.active, `seed=${seed}`).toBe(0);
};

describe('dictation store', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('never records or sends before a tap, prevents double recording, stops reading aloud, and releases mic', { meta: { guards: ['R392.4'] } }, async () => {
    const h = makeHarness();
    expect([h.counts.active, h.counts.posts]).toEqual([0, 0]);
    h.store.start(DIARY); h.store.start(NOTE); await flush();
    expect([h.openMic.mock.calls.length, h.stopSpeech.mock.calls.length, h.counts.active]).toEqual([1, 1, 1]);
    h.feed(8000); h.store.stop(); h.store.stop(); await flush();
    expect([h.counts.active, h.post.mock.calls.length, h.store.snapshot().phase]).toEqual([0, 1, 'result']);
  });

  it('auto-stops at 120 seconds with a notice and keeps edits per version when toggling', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    h.store.start(DIARY); await flush(); h.feed(8000);
    vi.advanceTimersByTime(120_000); await flush();
    expect(h.store.snapshot()).toMatchObject({ autoStopped: true, phase: 'result' });
    h.store.edit('去公园啦！'); h.store.toggleVersion();
    expect(h.store.snapshot().text).toBe('去公圆');
    h.store.edit('去公圆玩'); h.store.toggleVersion();
    expect(h.store.snapshot().text).toBe('去公园啦！');
    h.store.toggleVersion(); expect(h.store.snapshot().text).toBe('去公圆玩');
  });

  it('maps every failure including too short, mic denied, 503, 422 and 60s timeout', { meta: { guards: ['R392.5'] } }, async () => {
    expect((await runStop(makeHarness(), 1000)).error).toBe(ERROR_TEXT.nothingHeard);
    const denied = makeHarness({ openMic: async () => { throw new Error('NotAllowedError'); } });
    denied.store.start(DIARY); await flush();
    expect(denied.store.snapshot().error).toBe(ERROR_TEXT.micDenied);
    expect((await runStop(makeHarness({ post: async () => { throw new DictationHttpError(503); } }))).error).toBe(ERROR_TEXT.unavailable);
    expect((await runStop(makeHarness({ post: async () => { throw new DictationHttpError(422); } }))).error).toBe(ERROR_TEXT.nothingHeard);
  });

  it('aborts and shows failed error after 60s timeout', async () => {
    vi.useFakeTimers();
    const slow = makeHarness({ post: (_w, sig) => new Promise((_r, rej) => sig.addEventListener('abort', () => rej(new Error('aborted')))) });
    slow.store.start(DIARY); await flush(); slow.feed(8000); slow.store.stop(); await flush();
    vi.advanceTimersByTime(60_000); await flush();
    expect(slow.store.snapshot().error).toBe(ERROR_TEXT.failed);
  });

  it('keeps the panel open when inserting overflows or task is missing, and counts leaving as stop', { meta: { guards: ['R392.6'] } }, async () => {
    const h = makeHarness();
    h.store.start(NOTE); await flush(); h.feed(8000); h.store.leave(); await flush();
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', target: NOTE });
    h.store.applyInsert(() => 'too_long');
    expect(h.store.snapshot()).toMatchObject({ phase: 'result', notice: '放不下了，请先删短一点。' });
    h.store.applyInsert(() => 'missing');
    expect(h.store.snapshot().phase).toBe('result');
    h.store.applyInsert(() => 'ok');
    expect(h.store.snapshot().phase).toBe('idle');
  });

  it('releases the mic on every random path across 80 seeded sequences and never double-records', async () => {
    for (let seed = 1; seed <= 80; seed += 1) await runRandomSeed(seed);
  });
});
