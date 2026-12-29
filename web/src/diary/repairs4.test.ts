import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply } from './api';
import { diaryStatusMessage } from './logic';
import { createDiaryStore } from './store';
import { nextTypedDiary } from './store-flight';

const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const DAY = '2026-12-28';
const DAY2 = '2026-12-29';

const makeServer = () => {
  const rows = new Map<string, { text: string; version: number }>();
  const sent: string[] = [];
  let loseNext = false;
  const put = async (day: string, body: DiaryPutBody): Promise<DiaryPutReply> => {
    sent.push(body.text);
    const version = (rows.get(day)?.version ?? 0) + 1;
    rows.set(day, { text: body.text, version });
    if (loseNext) { loseNext = false; throw new DiaryRequestError(500); }
    return { day, text: body.text, version, merged: false };
  };
  const get = async () => ({ days: [...rows.entries()].map(([day, r]) => ({ day, text: r.text, version: r.version })) });
  return { api: { get, put }, sent, rows, loseOnce: () => { loseNext = true; }, serverText: (d = DAY) => rows.get(d)?.text ?? '' };
};

const setupLostSaveB = async () => {
  const srv = makeServer();
  const store = createDiaryStore(srv.api, DAY);
  store.show(DAY); await flush();
  store.type(DAY, 'A', false); store.flush(DAY); await flush();
  expect(srv.serverText()).toBe('A');
  expect(diaryStatusMessage(store.snapshot().entries[DAY])).toBe('已保存');
  srv.loseOnce();
  store.type(DAY, 'B', false); store.flush(DAY); await flush();
  expect(srv.serverText()).toBe('B');
  expect(store.snapshot().entries[DAY]!.status).toBe('failed');
  return { srv, store };
};

describe('T164 diary undo after lost save answer repairs', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('sends serverText again when undoing after a lost save answer (2a)', { meta: { guards: ['R392.49'] } }, async () => {
    vi.useFakeTimers();
    const { srv, store } = await setupLostSaveB();
    store.type(DAY, 'A', false);
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).not.toBe('已保存');
    expect(store.snapshot().entries[DAY]!.dirty).toBe(true);
    await vi.advanceTimersByTimeAsync(600); await flush();
    expect(srv.sent).toEqual(['A', 'B', 'A']);
    expect(srv.serverText()).toBe('A');
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).toBe('已保存');
  });

  it('sends serverText when undoing through an intermediate text before any save leaves (2b)', { meta: { guards: ['R392.50'] } }, async () => {
    vi.useFakeTimers();
    const { srv, store } = await setupLostSaveB();
    store.type(DAY, 'C', false);
    store.type(DAY, 'A', false);
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).not.toBe('已保存');
    await vi.advanceTimersByTimeAsync(600); await flush();
    expect(srv.sent).toEqual(['A', 'B', 'A']);
    expect(srv.serverText()).toBe('A');
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).toBe('已保存');
  });

  it('sends serverText when going back to it during IME composition after a lost answer (2c)', { meta: { guards: ['R392.51'] } }, async () => {
    vi.useFakeTimers();
    const { srv, store } = await setupLostSaveB();
    store.compose(DAY);
    store.type(DAY, 'Api', true);
    store.type(DAY, 'A', false);
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).not.toBe('已保存');
    store.compose(DAY);
    store.type(DAY, 'Apin', true);
    store.flush(DAY); await flush();
    expect(srv.sent).toEqual(['A', 'B', 'A']);
    expect(srv.serverText()).toBe('A');
    store.type(DAY, 'A', false); await flush();
    expect(store.snapshot().entries[DAY]!.dirty).toBe(false);
    expect(store.snapshot().entries[DAY]!.unsure).toBeUndefined();
  });

  it('sends serverText when undoing after changing to another day and back (2d)', { meta: { guards: ['R392.52'] } }, async () => {
    vi.useFakeTimers();
    const { srv, store } = await setupLostSaveB();
    store.select(DAY2); await flush();
    store.select(DAY); await flush();
    store.type(DAY, 'A', false);
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).not.toBe('已保存');
    await vi.advanceTimersByTimeAsync(600); await flush();
    expect(srv.sent).toEqual(['A', 'B', 'A']);
    expect(srv.serverText()).toBe('A');
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).toBe('已保存');
  });

  it('sends nothing on an ordinary undo when no save failed (2e)', { meta: { guards: ['R392.53'] } }, async () => {
    vi.useFakeTimers();
    const srv = makeServer();
    const store = createDiaryStore(srv.api, DAY);
    store.show(DAY); await flush();
    store.type(DAY, 'A', false); store.flush(DAY); await flush();
    store.type(DAY, 'B', false);
    store.type(DAY, 'A', false);
    await vi.advanceTimersByTimeAsync(600); await flush();
    expect(srv.sent).toEqual(['A']);
    expect(srv.serverText()).toBe('A');
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).toBe('已保存');
  });

  it('stays unsure when a merge held back while composing is joined after a later lost save (2f)', { meta: { guards: ['R392.55'] } }, () => {
    const held = { sent: 'A', merged: 'A\n\nB', other: 'B', version: 2 };
    const composing = {
      text: 'A', serverText: 'A', version: 1, dirty: true, composing: true, hold: 'composition' as const,
      status: 'failed' as const, mergedNotice: true, pendingMerges: [held],
    };
    const lost = nextTypedDiary({ ...composing, unsure: true }, 'A', false);
    expect(lost.next).toMatchObject({ text: 'A\n\nB', dirty: true, unsure: true });
    expect(lost.action).toBe('schedule');
    expect(nextTypedDiary({ ...composing, status: 'idle' }, 'A', false).next).toMatchObject({ text: 'A\n\nB', dirty: false });
  });
});
