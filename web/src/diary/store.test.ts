import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiaryPutBody, DiaryPutReply, DiaryRange } from './api';
import { DiaryRequestError } from './api';
import { createDiaryStore } from './store';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flushMicro = () => Promise.resolve().then(() => Promise.resolve());
const okPut = async (day: string, body: DiaryPutBody) => ({ day, text: body.text, version: 1, merged: false });
const openStore = async (api: Parameters<typeof createDiaryStore>[0]) => {
  const store = createDiaryStore(api, '2026-12-28');
  store.show('2026-12-28');
  await flushMicro();
  return store;
};

describe('diary store', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('debounces typing by 600ms, skips IME composition and flushes on blur', async () => {
    vi.useFakeTimers();
    const puts: DiaryPutBody[] = [];
    const store = await openStore({ get: async () => ({ days: [] }), put: async (d, b) => { puts.push(b); return okPut(d, b); } });
    store.compose('2026-12-28');
    store.type('2026-12-28', 'nih', true);
    vi.advanceTimersByTime(1000);
    expect(puts).toHaveLength(0);
    store.type('2026-12-28', '你好', false);
    vi.advanceTimersByTime(599);
    expect(puts).toHaveLength(0);
    vi.advanceTimersByTime(1);
    await flushMicro();
    expect(puts[0]).toMatchObject({ text: '你好', base: 0, seq: 1 });
    store.type('2026-12-28', '你好！', false);
    store.flush('2026-12-28');
    expect(puts.map((p) => p.text)).toEqual(['你好', '你好！']);
  });

  it('sends one request per day at a time and keeps newer text when an answer arrives', async () => {
    const [first, second] = [deferred<DiaryPutReply>(), deferred<DiaryPutReply>()];
    const calls: DiaryPutBody[] = [];
    const store = await openStore({ get: async () => ({ days: [] }), put: (_d, b) => { calls.push(b); return calls.length === 1 ? first.promise : second.promise; } });
    store.type('2026-12-28', '第一版', false);
    store.flush('2026-12-28');
    store.type('2026-12-28', '第一版加第二版', false);
    store.flush('2026-12-28');
    expect(calls).toHaveLength(1);
    first.resolve({ day: '2026-12-28', text: '第一版', version: 1, merged: false });
    await flushMicro();
    expect(calls.map((c) => c.text)).toEqual(['第一版', '第一版加第二版']);
    second.resolve({ day: '2026-12-28', text: '第一版加第二版', version: 2, merged: false });
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']!.status).toBe('saved');
  });

  it('handles merged responses without discarding typing after request start', async () => {
    const [req, second] = [deferred<DiaryPutReply>(), deferred<DiaryPutReply>()];
    const puts: DiaryPutBody[] = [];
    const store = await openStore({ get: async () => ({ days: [] }), put: (_d, b) => { puts.push(b); return puts.length === 1 ? req.promise : second.promise; } });
    store.type('2026-12-28', '我的', false);
    store.flush('2026-12-28');
    store.type('2026-12-28', '我的新增', false);
    req.resolve({ day: '2026-12-28', text: '我的\n\n他的', version: 2, merged: true, other: '他的' });
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']).toMatchObject({ text: '我的新增\n\n他的', mergedNotice: true, version: 2 });
    expect(puts[1]).toMatchObject({ text: '我的新增\n\n他的', base: 2 });
  });

  it('shows read-only other text on 409 too_long and keeps base unchanged', async () => {
    const store = await openStore({
      get: async () => ({ days: [] }),
      put: async () => { throw new DiaryRequestError(409, { code: 'too_long', text: '另一台很多字', version: 5 }); },
    });
    store.type('2026-12-28', '我很多字', false);
    store.flush('2026-12-28');
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']).toMatchObject({ text: '我很多字', tooLongOther: '另一台很多字', version: 0, status: 'too_long' });
  });

  it('marks failed week loads as failed', async () => {
    const store = await openStore({ get: async () => ({ days: [] }), put: okPut });
    store.select('2026-12-20');
    const bad = await openStore({ get: async () => { throw new Error('offline'); }, put: okPut });
    expect(store.snapshot().weeks['2026-12-14']).toBeTruthy();
    expect(bad.snapshot().weeks['2026-12-28']!.load).toBe('failed');
  });

  it('drops stale week loads older than a save', async () => {
    const [stale, fresh] = [deferred<DiaryRange>(), deferred<DiaryRange>()];
    let gets = 0;
    const store = createDiaryStore({ get: () => { gets += 1; return gets === 1 ? stale.promise : fresh.promise; }, put: okPut }, '2026-12-28');
    store.show('2026-12-28');
    store.type('2026-12-28', '刚写的', false);
    store.flush('2026-12-28');
    await flushMicro();
    stale.resolve({ days: [{ day: '2026-12-28', text: '旧的', version: 1 }] });
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']!.text).toBe('刚写的');
    expect(gets).toBe(2);
  });

  it('flushes with keepalive flag on suspend and keeps waiting text across leave/show', async () => {
    const calls: { keepalive?: boolean; text: string }[] = [];
    const store = await openStore({
      get: async () => ({ days: [] }),
      put: async (_d, b, o) => { calls.push({ keepalive: o?.keepalive, text: b.text }); throw new Error('offline'); },
    });
    store.type('2026-12-28', '待保存', false);
    store.leave();
    await flushMicro();
    store.show('2026-12-28');
    await flushMicro();
    store.type('2026-12-28', '待保存2', false);
    store.suspend();
    await flushMicro();
    expect(calls).toEqual([{ keepalive: true, text: '待保存' }, { keepalive: true, text: '待保存2' }]);
  });

  it('does not auto-retry a failed day on day change or blur until retry is pressed', { meta: { guards: ['R392.7'] } }, async () => {
    let calls = 0;
    const store = await openStore({
      get: async () => ({ days: [] }),
      put: async (d, b) => { calls += 1; if (calls === 1) throw new Error('offline'); return okPut(d, b); },
    });
    store.type('2026-12-28', '没发出去', false);
    store.flush('2026-12-28');
    await flushMicro();
    store.select('2026-12-29');
    store.flush('2026-12-28');
    await flushMicro();
    expect(calls).toBe(1);
    store.retry('2026-12-28');
    await flushMicro();
    expect(calls).toBe(2);
    expect(store.snapshot().entries['2026-12-28']!.status).toBe('saved');
  });
});
