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

describe('diary store', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('debounces typing by 600ms, skips IME composition and flushes on blur', async () => {
    vi.useFakeTimers();
    const puts: { day: string; body: DiaryPutBody }[] = [];
    const store = createDiaryStore({
      get: async () => ({ days: [] }),
      put: async (day, body) => { puts.push({ day, body }); return { day, text: body.text, version: 1, merged: false }; },
    }, '2026-12-28');
    store.show('2026-12-28');
    await flushMicro();
    store.compose('2026-12-28');
    store.type('2026-12-28', 'nih', true);
    vi.advanceTimersByTime(1000);
    expect(puts).toHaveLength(0);
    store.type('2026-12-28', '你好', false);
    vi.advanceTimersByTime(599);
    expect(puts).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(puts).toHaveLength(1);
    expect(puts[0]!.body).toMatchObject({ text: '你好', base: 0, seq: 1 });
    await flushMicro();
    store.type('2026-12-28', '你好！', false);
    store.flush('2026-12-28');
    expect(puts).toHaveLength(2);
    expect(puts[1]!.body.text).toBe('你好！');
  });

  it('sends one request per day at a time and keeps newer text when an answer arrives', async () => {
    const first = deferred<DiaryPutReply>();
    const second = deferred<DiaryPutReply>();
    const calls: DiaryPutBody[] = [];
    const store = createDiaryStore({
      get: async () => ({ days: [] }),
      put: (_day, body) => { calls.push(body); return calls.length === 1 ? first.promise : second.promise; },
    }, '2026-12-28');
    store.show('2026-12-28');
    await flushMicro();
    store.type('2026-12-28', '第一版', false);
    store.flush('2026-12-28');
    store.type('2026-12-28', '第一版加第二版', false);
    store.flush('2026-12-28');
    expect(calls).toHaveLength(1);
    first.resolve({ day: '2026-12-28', text: '第一版', version: 1, merged: false });
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']!.text).toBe('第一版加第二版');
    expect(calls).toHaveLength(2);
    expect(calls[1]!.text).toBe('第一版加第二版');
    second.resolve({ day: '2026-12-28', text: '第一版加第二版', version: 2, merged: false });
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']!.status).toBe('saved');
  });

  it('handles merged responses without discarding typing after request start', async () => {
    const req = deferred<DiaryPutReply>();
    const second = deferred<DiaryPutReply>();
    const puts: DiaryPutBody[] = [];
    const store = createDiaryStore({
      get: async () => ({ days: [] }),
      put: (_day, body) => { puts.push(body); return puts.length === 1 ? req.promise : second.promise; },
    }, '2026-12-28');
    store.show('2026-12-28');
    await flushMicro();
    store.type('2026-12-28', '我的', false);
    store.flush('2026-12-28');
    store.type('2026-12-28', '我的新增', false);
    req.resolve({ day: '2026-12-28', text: '我的\n\n他的', version: 2, merged: true });
    await flushMicro();
    const entry = store.snapshot().entries['2026-12-28']!;
    expect(entry.text).toBe('我的新增\n\n他的');
    expect(entry.mergedNotice).toBe(true);
    expect(entry.version).toBe(2);
    expect(puts).toHaveLength(2);
    expect(puts[1]).toMatchObject({ text: '我的新增\n\n他的', base: 2 });
  });

  it('shows read-only other text on 409 too_long and keeps base unchanged', async () => {
    const store = createDiaryStore({
      get: async () => ({ days: [] }),
      put: async () => { throw new DiaryRequestError(409, { code: 'too_long', text: '另一台很多字', version: 5 }); },
    }, '2026-12-28');
    store.show('2026-12-28');
    await flushMicro();
    store.type('2026-12-28', '我很多字', false);
    store.flush('2026-12-28');
    await flushMicro();
    const entry = store.snapshot().entries['2026-12-28']!;
    expect(entry.text).toBe('我很多字');
    expect(entry.tooLongOther).toBe('另一台很多字');
    expect(entry.version).toBe(0);
    expect(entry.status).toBe('too_long');
  });

  it('drops stale week loads older than a save and keeps failed days disabled', async () => {
    const slowLoad = deferred<DiaryRange>();
    let gets = 0;
    const store = createDiaryStore({
      get: () => {
        gets += 1;
        return gets === 1 ? slowLoad.promise : Promise.reject(new Error('offline'));
      },
      put: async (day, body) => ({ day, text: body.text, version: 1, merged: false }),
    }, '2026-12-28');
    store.show('2026-12-28');
    await flushMicro();
    store.select('2026-12-20');
    await flushMicro();
    expect(store.snapshot().weeks['2026-12-14']!.load).toBe('failed');
    // Stale load from before any edit resolves after a save must not clobber local text.
    const stale = deferred<DiaryRange>();
    const fresh = deferred<DiaryRange>();
    let gets2 = 0;
    const store2 = createDiaryStore({
      get: () => { gets2 += 1; return gets2 === 1 ? stale.promise : fresh.promise; },
      put: async (day, body) => ({ day, text: body.text, version: 2, merged: false }),
    }, '2026-12-28');
    store2.show('2026-12-28');
    store2.type('2026-12-28', '刚写的', false);
    store2.flush('2026-12-28');
    await flushMicro();
    stale.resolve({ days: [{ day: '2026-12-28', text: '旧的', version: 1 }] });
    await flushMicro();
    expect(store2.snapshot().entries['2026-12-28']!.text).toBe('刚写的');
    expect(gets2).toBe(2);
  });

  it('flushes with keepalive flag on suspend and keeps waiting text across leave/show', async () => {
    const calls: { keepalive?: boolean; text: string }[] = [];
    const store = createDiaryStore({
      get: async () => ({ days: [] }),
      put: async (day, body, opts) => {
        calls.push({ keepalive: opts?.keepalive, text: body.text });
        throw new Error('offline');
      },
    }, '2026-12-28');
    store.show('2026-12-28');
    await flushMicro();
    store.type('2026-12-28', '待保存', false);
    store.leave();
    await flushMicro();
    expect(calls[0]).toEqual({ keepalive: false, text: '待保存' });
    expect(store.snapshot().entries['2026-12-28']!.status).toBe('failed');
    store.show('2026-12-28');
    await flushMicro();
    expect(store.snapshot().entries['2026-12-28']!.text).toBe('待保存');
    store.type('2026-12-28', '待保存2', false);
    store.suspend();
    await flushMicro();
    expect(calls[1]).toEqual({ keepalive: true, text: '待保存2' });
  });
});
