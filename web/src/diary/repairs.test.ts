import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiaryPutBody, DiaryPutReply, DiaryRange } from './api';
import { diaryStatusMessage, MAX_DIARY_LENGTH, reconcileMerge } from './logic';
import { createDiaryStore } from './store';
import { attachDiaryListeners } from './useDiary';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };
const okPut = async (day: string, b: DiaryPutBody): Promise<DiaryPutReply> => ({ day, text: b.text, version: 1, merged: false });
const openStore = async (api: Parameters<typeof createDiaryStore>[0], day = '2026-12-28') => {
  const store = createDiaryStore(api, day);
  store.show(day);
  await flush();
  return store;
};

const makeDom = () => {
  const docL = new Map<string, Set<() => void>>();
  const winL = new Map<string, Set<() => void>>();
  const on = (m: Map<string, Set<() => void>>) => (n: string, f: () => void) => { m.set(n, new Set([...(m.get(n) ?? []), f])); };
  const off = (m: Map<string, Set<() => void>>) => (n: string, f: () => void) => { m.get(n)?.delete(f); };
  const emit = (m: Map<string, Set<() => void>>, n: string) => m.get(n)?.forEach((f) => f());
  const doc = { visibilityState: 'visible', addEventListener: on(docL), removeEventListener: off(docL) };
  const win = { addEventListener: on(winL), removeEventListener: off(winL) };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  return {
    hide: () => { doc.visibilityState = 'hidden'; emit(docL, 'visibilitychange'); },
    pagehide: () => emit(winL, 'pagehide'),
  };
};

const runImeExit = async (dom: ReturnType<typeof makeDom>, action: 'select' | 'hide' | 'pagehide') => {
  const puts: string[] = [];
  const store = await openStore({ get: async () => ({ days: [] }), put: async (d, b) => { puts.push(b.text); return okPut(d, b); } });
  const detach = attachDiaryListeners(store);
  try {
    store.type('2026-12-28', '妈妈', false);
    store.compose('2026-12-28');
    store.type('2026-12-28', '妈妈qu', true);
    if (action === 'select') store.select('2026-12-29');
    else if (action === 'hide') dom.hide();
    else dom.pagehide();
    await flush();
    expect(puts, action).toEqual(['妈妈']);
    expect(store.snapshot().entries['2026-12-28']!.text, action).toBe('妈妈qu');
  } finally { detach(); }
};

const makeOverlapStore = async (calls: { text: string; keepalive?: boolean }[]) => {
  const [first, second] = [deferred<DiaryPutReply>(), deferred<DiaryPutReply>()];
  const store = await openStore({
    get: async () => ({ days: [] }),
    put: (_d, b, o) => { calls.push({ text: b.text, keepalive: o?.keepalive }); return calls.length === 1 ? first.promise : second.promise; },
  });
  return { store, first, second };
};

const assertMergeAfterComposition = async () => {
  const first = deferred<DiaryPutReply>();
  const puts: DiaryPutBody[] = [];
  const store = await openStore({ get: async () => ({ days: [] }), put: (d, b) => { puts.push(b); return puts.length === 1 ? first.promise : okPut(d, b); } });
  store.type('2026-12-28', '我写的', false); store.flush('2026-12-28');
  store.compose('2026-12-28'); store.type('2026-12-28', '我写的hao', true);
  first.resolve({ day: '2026-12-28', text: '我写的\n\n妈妈写的', version: 2, merged: true, other: '妈妈写的' });
  await flush();
  expect(store.snapshot().entries['2026-12-28']).toMatchObject({ text: '我写的hao', composing: true });
  store.type('2026-12-28', '我写的好', false);
  await flush();
  const text = store.snapshot().entries['2026-12-28']!.text;
  expect(text).toContain('我写的好'); expect(text).toContain('妈妈写的');
  store.flush('2026-12-28'); await flush();
  expect(puts.at(-1)?.text).toContain('妈妈写的');
};

describe('F164 diary repairs', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('never strips sent text with replace and keeps both texts whole when unsafe', { meta: { guards: ['R392.8'] } }, () => {
    const out = reconcileMerge('我画了一只猫', '我', '今天我和妈妈', '今天我和妈妈');
    expect(out).toContain('今天我和妈妈');
    expect(out).toContain('我画了一只猫');
    expect(out).not.toContain('今天和妈妈');
    expect(reconcileMerge('甲'.repeat(12_000), '甲', '乙'.repeat(12_000), '乙'.repeat(12_000)).length).toBeGreaterThan(MAX_DIARY_LENGTH);
  });

  it('marks too_long without cutting text when client-side merge exceeds 20000', async () => {
    const first = deferred<DiaryPutReply>();
    const store = await openStore({ get: async () => ({ days: [] }), put: () => first.promise });
    store.type('2026-12-28', '甲', false); store.flush('2026-12-28');
    store.type('2026-12-28', '甲'.repeat(11_000), false);
    first.resolve({ day: '2026-12-28', text: '乙'.repeat(11_000), version: 2, merged: true, other: '乙'.repeat(11_000) });
    await flush();
    expect(store.snapshot().entries['2026-12-28']).toMatchObject({
      text: '甲'.repeat(11_000), tooLongOther: '乙'.repeat(11_000), status: 'too_long', version: 0,
    });
  });

  it('sends text typed while a save is running on suspend, pagehide and leave', { meta: { guards: ['R392.9'] } }, async () => {
    const calls: { text: string; keepalive?: boolean }[] = [];
    const { store, first, second } = await makeOverlapStore(calls);
    store.type('2026-12-28', '第一句', false); store.flush('2026-12-28');
    store.type('2026-12-28', '第一句第二句', false); store.suspend();
    expect(calls).toEqual([{ text: '第一句', keepalive: true }, { text: '第一句第二句', keepalive: true }]);
    second.resolve({ day: '2026-12-28', text: '第一句第二句', version: 2, merged: false }); await flush();
    first.resolve({ day: '2026-12-28', text: '第一句', version: 1, merged: false }); await flush();
    expect(store.snapshot().entries['2026-12-28']).toMatchObject({ text: '第一句第二句', status: 'saved', version: 2 });
  });

  it('sends text typed while a save is running when leaving to another tab', async () => {
    const calls: { text: string; keepalive?: boolean }[] = [];
    const { store } = await makeOverlapStore(calls);
    store.type('2026-12-28', '第一段', false); store.flush('2026-12-28');
    store.type('2026-12-28', '第一段第二段', false); store.leave();
    expect(calls.map((c) => c.text)).toEqual(['第一段', '第一段第二段']);
  });

  it('saves chosen Chinese text before an open syllable and never sends half pinyin', { meta: { guards: ['R392.10'] } }, async () => {
    vi.useFakeTimers();
    const puts: string[] = [];
    const store = await openStore({ get: async () => ({ days: [] }), put: async (d, b) => { puts.push(b.text); return okPut(d, b); } });
    store.type('2026-12-28', '今天', false); store.compose('2026-12-28'); store.type('2026-12-28', '今天wo', true);
    expect(diaryStatusMessage(store.snapshot().entries['2026-12-28'])).toBe('正在保存…');
    await vi.advanceTimersByTimeAsync(600); await flush();
    expect(puts).toEqual(['今天']);
    expect(store.snapshot().entries['2026-12-28']!.text).toBe('今天wo');
    expect(diaryStatusMessage(store.snapshot().entries['2026-12-28'])).toBe('');
  });

  it('flushes committed Chinese text on day change, hiding and pagehide without half pinyin', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T10:00:00+08:00'));
    const dom = makeDom();
    for (const action of ['select', 'hide', 'pagehide'] as const) await runImeExit(dom, action);
  });

  it('does not change box text during composition when a merge arrives and applies it at composition end', { meta: { guards: ['R392.11'] } }, () => assertMergeAfterComposition());

  it('parks composition on day change so the day is never stuck composing forever', async () => {
    const puts: string[] = [];
    const store = await openStore({ get: async (): Promise<DiaryRange> => ({ days: [] }), put: async (d, b) => { puts.push(b.text); return okPut(d, b); } });
    store.type('2026-12-28', '星期二', false); store.compose('2026-12-28'); store.type('2026-12-28', '星期二hao', true);
    store.select('2026-12-29'); await flush();
    expect(puts).toEqual(['星期二']);
    expect(store.snapshot().entries['2026-12-28']!.composing).toBe(false);
    expect(diaryStatusMessage(store.snapshot().entries['2026-12-28'])).toBe('没保存。');
    store.select('2026-12-28'); store.type('2026-12-28', '星期二好', false); store.flush('2026-12-28'); await flush();
    expect(puts).toEqual(['星期二', '星期二好']);
  });
});
