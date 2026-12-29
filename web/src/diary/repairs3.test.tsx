import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply, type DiaryRange } from './api';
import { DiarySection } from './DiarySection';
import { diaryStatusMessage, MAX_DIARY_LENGTH } from './logic';
import { createDiaryStore } from './store';
import { unsavedItems } from '../today/unsaved';
import { insertIntoDiary } from '../dictation/insert';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const DAY = '2026-12-28';
const okPut = async (d: string, b: DiaryPutBody): Promise<DiaryPutReply> => ({ day: d, text: b.text, version: 1, merged: false });

const checkSmallKeepalive = async () => {
  const calls: { text: string; keepalive?: boolean }[] = [];
  const store = createDiaryStore({
    get: async () => ({ days: [] }),
    put: (_d, b, opts) => { calls.push({ text: b.text, keepalive: opts?.keepalive }); return deferred<DiaryPutReply>().promise; },
  }, DAY);
  store.show(DAY); await flush();
  store.type(DAY, '小段文字', false); store.flush(DAY);
  expect(calls).toEqual([{ text: '小段文字', keepalive: true }]);
  store.suspend();
  expect(calls).toHaveLength(1);
};

const checkBigResend = async () => {
  const bigCalls: { keepalive?: boolean }[] = [];
  const bigStore = createDiaryStore({
    get: async () => ({ days: [] }),
    put: (_d, _b, opts) => { bigCalls.push({ keepalive: opts?.keepalive }); return deferred<DiaryPutReply>().promise; },
  }, DAY);
  bigStore.show(DAY); await flush();
  bigStore.type(DAY, '汉'.repeat(20_000), false); bigStore.flush(DAY);
  expect(bigCalls).toEqual([{ keepalive: false }]);
  bigStore.suspend();
  expect(bigCalls).toEqual([{ keepalive: false }, { keepalive: false }]);
};

const checkClearTooLong = async () => {
  const puts: string[] = [];
  const put = async (d: string, b: DiaryPutBody) => {
    puts.push(b.text);
    if (puts.length === 1) throw new DiaryRequestError(409, { code: 'too_long', text: '甲'.repeat(16_000), version: 1 });
    return okPut(d, b);
  };
  const store = createDiaryStore({ get: async () => ({ days: [] }), put }, DAY);
  store.show(DAY); await flush();
  store.type(DAY, '乙'.repeat(5_000), false); store.flush(DAY); await flush();
  expect(store.snapshot().entries[DAY]!.status).toBe('too_long');
  store.type(DAY, '保留', false);
  expect(store.snapshot().entries[DAY]!.text).toBe('保留');
  expect(store.snapshot().entries[DAY]!.status).not.toBe('too_long');
  store.flush(DAY); await flush();
  expect(puts).toEqual(['乙'.repeat(5_000), '保留']);
  expect(store.snapshot().entries[DAY]!.status).toBe('saved');
};

const checkAbandonedWeek = async () => {
  const july5 = deferred<DiaryRange>();
  const requested: string[] = [];
  const store = createDiaryStore({
    get: (from) => {
      requested.push(from);
      return from === '2027-07-05' && requested.filter((f) => f === '2027-07-05').length === 1 ? july5.promise : Promise.resolve({ days: [] });
    },
    put: okPut,
  }, '2027-07-01');
  store.show('2027-07-01'); await flush();
  store.select('2027-07-05'); await flush();
  expect(store.snapshot().weeks['2027-07-05']?.load).toBe('loading');
  store.select('2027-07-01'); await flush(); store.leave();
  july5.resolve({ days: [] }); await flush();
  store.show('2027-07-01'); await flush(); store.select('2027-07-05'); await flush();
  expect(store.snapshot().weeks['2027-07-05']?.load).toBe('ready');
  expect(requested.filter((f) => f === '2027-07-05').length).toBeGreaterThanOrEqual(2);
};

describe('T164 review2 diary repairs', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('keeps other paragraph when contained text was sent and replaced in flight (B4)', { meta: { guards: ['R392.27'] } }, async () => {
    const first = deferred<DiaryPutReply>();
    const puts: DiaryPutBody[] = [];
    const store = createDiaryStore({
      get: async () => ({ days: [] }),
      put: (d, b) => { puts.push(b); return puts.length === 1 ? first.promise : okPut(d, b); },
    }, DAY);
    store.show(DAY); await flush();
    store.type(DAY, '晴天', false); store.flush(DAY);
    store.type(DAY, '雨天', false);
    const reply = { day: DAY, text: '晴天\n\n小猫', version: 2, merged: true, other: '晴天\n\n小猫' } as DiaryPutReply;
    first.resolve(reply); await flush();
    const after = store.snapshot().entries[DAY]!.text;
    expect(after).toContain('雨天');
    expect(after).toContain('晴天');
    expect(after).toContain('小猫');
  });

  it('sends ordinary diary writes with keepalive when small and resends big bodies on suspend (B1)', { meta: { guards: ['R392.28'] } }, async () => {
    await checkSmallKeepalive();
    await checkBigResend();
  });

  it('marks text above 20000 chars as too_long, never says 已保存, keeps text and warns everywhere (B9)', { meta: { guards: ['R392.29'] } }, async () => {
    const store = createDiaryStore({ get: async () => ({ days: [] }), put: okPut }, DAY);
    store.show(DAY); await flush();
    store.type(DAY, '好', false); store.flush(DAY); await flush();
    expect(diaryStatusMessage(store.snapshot().entries[DAY])).toBe('已保存');
    const huge = '长'.repeat(MAX_DIARY_LENGTH + 1);
    store.type(DAY, huge, false); store.flush(DAY); await flush();
    const entry = store.snapshot().entries[DAY]!;
    expect(entry.text).toBe(huge);
    expect(entry.status).toBe('too_long');
    expect(diaryStatusMessage(entry)).not.toBe('已保存');
    const html = renderToStaticMarkup(<DiarySection day={DAY} today={DAY} diary={{ store, state: store.snapshot() }} />);
    expect(html).toContain('太长了，请删短一点再保存。');
    expect(html).not.toContain('已保存');
    const items = unsavedItems({ day: '2026-12-29', today: '2026-12-29', entries: {}, weeks: {}, visible: true, epoch: 0, dayShown: true }, store.snapshot().entries);
    expect(items.some((i) => i.kind === 'diary' && i.day === DAY && !i.canRetry)).toBe(true);
  });

  it('clears too_long and saves shortened text after 409 conflict without erasing text (B10)', { meta: { guards: ['R392.30', 'R392.33'] } }, async () => {
    vi.useFakeTimers();
    await checkClearTooLong();
  });

  it('reloads an abandoned loading week after leaving and returning (B12 / F164.15)', { meta: { guards: ['R392.31'] } }, () => checkAbandonedWeek());

  it('never reports ok from insertIntoDiary when the diary store refuses the append', { meta: { guards: ['R392.32'] } }, async () => {
    const store = createDiaryStore({ get: async () => ({ days: [] }), put: okPut }, DAY);
    store.show(DAY); await flush();
    const orig = store.append;
    store.append = () => ({ ok: false });
    expect(insertIntoDiary(store, DAY, '新的一句')).not.toBe('ok');
    store.append = orig;
  });
});
