import { afterEach, describe, expect, it, vi } from 'vitest';
import { DictationHttpError, ERROR_TEXT } from './api';
import { createDictationStore, type DictationDeps, type DictationTarget } from './store';

const DIARY_TARGET: DictationTarget = { kind: 'diary', day: '2026-12-28' };
const NOTE_TARGET: DictationTarget = { kind: 'note', day: '2026-12-28', taskId: 't1' };

const flush = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

const makeHarness = (overrides: Partial<DictationDeps> = {}) => {
  let activeMics = 0;
  let stopCalls = 0;
  let postCalls = 0;
  let speechStops = 0;
  let onFrame: ((f: Int16Array) => void) | undefined;
  const openMic = vi.fn(async (cb: (f: Int16Array) => void) => {
    activeMics += 1;
    onFrame = cb;
    return { stop: () => { activeMics -= 1; stopCalls += 1; onFrame = undefined; } };
  });
  const post = vi.fn(async () => {
    postCalls += 1;
    return { heard: '去公圆', text: '去公园', corrected: true };
  });
  const stopSpeech = vi.fn(() => { speechStops += 1; });
  const store = createDictationStore({ openMic, post, stopSpeech, ...overrides });
  const feed = (samples: number) => onFrame?.(new Int16Array(samples));
  return {
    store, openMic, post, stopSpeech, feed,
    stats: () => ({ activeMics, stopCalls, postCalls, speechStops }),
  };
};

describe('dictation store', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('never records or sends before a tap, prevents double recording, stops reading aloud, and releases mic', { meta: { guards: ['R392.4'] } }, async () => {
    const h = makeHarness();
    expect(h.stats()).toEqual({ activeMics: 0, stopCalls: 0, postCalls: 0, speechStops: 0 });
    h.store.start(DIARY_TARGET);
    h.store.start(NOTE_TARGET); // double tap / concurrent target ignored
    await flush();
    expect(h.openMic).toHaveBeenCalledTimes(1);
    expect(h.stopSpeech).toHaveBeenCalledTimes(1);
    expect(h.stats().activeMics).toBe(1);
    h.feed(8000); // 0.5 s at 16 kHz
    h.store.stop();
    h.store.stop(); // double tap ignored
    await flush();
    expect(h.stats().activeMics).toBe(0);
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(h.store.snapshot().phase).toBe('result');
  });

  it('auto-stops at 120 seconds with a notice and keeps edits per version when toggling', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    h.store.start(DIARY_TARGET);
    await flush();
    h.feed(8000);
    vi.advanceTimersByTime(120_000);
    await flush();
    const s1 = h.store.snapshot();
    expect(s1.autoStopped).toBe(true);
    expect(s1.phase).toBe('result');
    expect(h.stats().activeMics).toBe(0);
    h.store.edit('去公园啦！');
    h.store.toggleVersion();
    expect(h.store.snapshot().text).toBe('去公圆');
    h.store.edit('去公圆玩');
    h.store.toggleVersion();
    expect(h.store.snapshot().text).toBe('去公园啦！');
    h.store.toggleVersion();
    expect(h.store.snapshot().text).toBe('去公圆玩');
  });

  it('maps every failure including too short, mic denied, 503, 422 and 60s timeout', { meta: { guards: ['R392.5'] } }, async () => {
    // Shorter than 0.3s -> never sent
    const shortH = makeHarness();
    shortH.store.start(DIARY_TARGET);
    await flush();
    shortH.feed(1000);
    shortH.store.stop();
    await flush();
    expect(shortH.post).not.toHaveBeenCalled();
    expect(shortH.store.snapshot().error).toBe(ERROR_TEXT.nothingHeard);

    // Mic refused
    const denied = makeHarness({ openMic: async () => { throw new Error('NotAllowedError'); } });
    denied.store.start(DIARY_TARGET);
    await flush();
    expect(denied.store.snapshot().error).toBe(ERROR_TEXT.micDenied);

    // 503
    const unavail = makeHarness({ post: async () => { throw new DictationHttpError(503, 'provider_unavailable'); } });
    unavail.store.start(DIARY_TARGET);
    await flush();
    unavail.feed(8000);
    unavail.store.stop();
    await flush();
    expect(unavail.store.snapshot().error).toBe(ERROR_TEXT.unavailable);

    // 422 nothing_heard
    const empty = makeHarness({ post: async () => { throw new DictationHttpError(422, 'nothing_heard'); } });
    empty.store.start(DIARY_TARGET);
    await flush();
    empty.feed(8000);
    empty.store.stop();
    await flush();
    expect(empty.store.snapshot().error).toBe(ERROR_TEXT.nothingHeard);

    // 60s timeout
    vi.useFakeTimers();
    const slow = makeHarness({ post: (_wav, signal) => new Promise((_res, rej) => {
      signal.addEventListener('abort', () => rej(new Error('aborted')));
    }) });
    slow.store.start(DIARY_TARGET);
    await flush();
    slow.feed(8000);
    slow.store.stop();
    await flush();
    vi.advanceTimersByTime(60_000);
    await flush();
    expect(slow.store.snapshot().error).toBe(ERROR_TEXT.failed);
  });

  it('keeps the panel open when inserting overflows or task is missing, and counts leaving as stop', { meta: { guards: ['R392.6'] } }, async () => {
    const h = makeHarness();
    h.store.start(NOTE_TARGET);
    await flush();
    h.feed(8000);
    h.store.leave(); // leaving while listening counts as 说完了
    await flush();
    expect(h.stats().activeMics).toBe(0);
    expect(h.store.snapshot().phase).toBe('result');
    expect(h.store.snapshot().target).toEqual(NOTE_TARGET);
    h.store.applyInsert(() => 'too_long');
    expect(h.store.snapshot().phase).toBe('result');
    expect(h.store.snapshot().notice).toBe('放不下了，请先删短一点。');
    h.store.applyInsert(() => 'missing');
    expect(h.store.snapshot().phase).toBe('result');
    h.store.applyInsert(() => 'ok');
    expect(h.store.snapshot().phase).toBe('idle');
  });

  it('releases the mic on every random path across 80 seeded sequences and never double-records', async () => {
    const rng = (seed: number) => {
      let s = seed >>> 0;
      return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x1_0000_0000; };
    };
    for (let seed = 1; seed <= 80; seed += 1) {
      const rand = rng(seed);
      let maxActive = 0;
      let active = 0;
      let onFrame: ((f: Int16Array) => void) | undefined;
      let startedByTap = false;
      const store = createDictationStore({
        openMic: async (cb) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          onFrame = cb;
          return { stop: () => { active -= 1; onFrame = undefined; } };
        },
        post: async () => {
          expect(startedByTap).toBe(true);
          if (rand() < 0.25) throw new DictationHttpError(502, 'speech_failed');
          return { heard: '甲', text: '乙', corrected: rand() < 0.5 };
        },
        stopSpeech: () => undefined,
      });
      for (let step = 0; step < 12; step += 1) {
        const roll = rand();
        if (roll < 0.2) { startedByTap = true; store.start(rand() < 0.5 ? DIARY_TARGET : NOTE_TARGET); }
        else if (roll < 0.35) onFrame?.(new Int16Array(6000));
        else if (roll < 0.5) store.stop();
        else if (roll < 0.6) store.edit('改' + step);
        else if (roll < 0.7) store.toggleVersion();
        else if (roll < 0.8) store.leave();
        else if (roll < 0.9) store.again();
        else store.drop();
        await flush();
      }
      store.leave();
      await flush();
      expect(maxActive, `seed=${seed}`).toBeLessThanOrEqual(1);
      expect(active, `seed=${seed}`).toBe(0);
    }
  });
});
