import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskRequestError, type Task, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { createTodayStore } from './store';
import { TaskCard } from './TaskCard';
import { goneRecordFor, lostLabels, unsavedItems } from './unsaved';
import { acknowledge, edit, entryFor, isUnsaved, typeMinutes } from './saving';
import { taskKey } from './writes';

const noop = () => undefined;
const cardActions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const week = (item: Task = task): Week => ({ days: [{ day, tasks: [item] }] });

afterEach(() => { vi.unstubAllGlobals(); });

const makeSessionStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
};

const stubSyncFetch = (bodies: Record<string, unknown>[]) =>
  vi.fn(async (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    if (bodies.length === 1) return Response.json({ ...task, note: '另一台\n\n我写的', noteMerged: true });
    return new Response(JSON.stringify({ code: 'too_long', note: '对方长备注' }), { status: 409 });
  });

const checkFirstMergedSave = async (bodies: Record<string, unknown>[]) => {
  const store = createTodayStore(undefined, day);
  store.show(day);
  store.actions(day, task).type('note', '我写的');
  store.actions(day, task).flush('note');
  await vi.waitFor(() => expect(store.snapshot().entries[taskKey(day, task.id)]?.mergedNotice).toBe(true));
  const entry = store.snapshot().entries[taskKey(day, task.id)]!;
  expect(entry.base.note).toBe('另一台\n\n我写的');
  expect(renderToStaticMarkup(<TaskCard task={{ ...task, note: entry.base.note }} entry={entry} actions={cardActions} open />)).toContain('另一台设备也写了');
  expect(bodies[0]!.baseNote).toBe('');
  return entry.base.note;
};

const checkReloadTooLong = async (bodies: Record<string, unknown>[], baseNote: string) => {
  const store = createTodayStore(undefined, day);
  store.show(day);
  store.actions(day, { ...task, note: baseNote }).type('note', '本地超长');
  store.actions(day, { ...task, note: baseNote }).flush('note');
  await vi.waitFor(() => expect(store.snapshot().entries[taskKey(day, task.id)]?.status).toBe('too_long'));
  expect(bodies[1]!.writer).toBe(bodies[0]!.writer);
  expect(Number(bodies[1]!.seq)).toBeGreaterThan(Number(bodies[0]!.seq));
  expect(bodies[1]!.baseNote).toBe(baseNote);
  const entry = store.snapshot().entries[taskKey(day, task.id)]!;
  expect(isUnsaved(entry)).toBe(true);
  const html = renderToStaticMarkup(<TaskCard task={{ ...task, note: '本地超长' }} entry={entry} actions={cardActions} open />);
  expect(html).toContain('放不下');
  expect(html).toContain('对方长备注');
  store.select('2026-12-29');
  expect(unsavedItems(store.snapshot())[0]?.text).toContain('放不下');
};

describe('T162 web sync, merge notices and parked minutes', () => {
  it('sends writer, growing seq across reload, baseNote, and renders merge notice and too_long panel', { meta: { guards: ['R397.5'] } }, async () => {
    vi.stubGlobal('sessionStorage', makeSessionStorage());
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', stubSyncFetch(bodies));
    const baseNote = await checkFirstMergedSave(bodies);
    await checkReloadTooLong(bodies, baseNote);
  });

  it('reconciles a merged note when user kept typing in flight', () => {
    const start = { ...edit(entryFor(day, task), { note: '我' }), sent: { note: '我' } };
    const typedMore = edit(start, { note: '我和妈妈' }, 'typing');
    const merged = acknowledge(typedMore, { ...task, note: '另一台\n\n我', noteMerged: true, noteOther: '另一台' } as Task);
    expect(merged.mergedNotice).toBe(true);
    expect(merged.pending.note).toBe('我和妈妈\n\n另一台');
  });

  it('does not advance base.note on a non-note response while user has an unsent note edit', () => {
    const start = { ...edit(entryFor(day, task), { difficulty: 'hard' }), sent: { difficulty: 'hard' as const } };
    const typing = edit(start, { note: '我写的' }, 'typing');
    const after = acknowledge(typing, { ...task, difficulty: 'hard', note: '另一台' });
    expect(after.base.note).toBe('');
    expect(after.pending.note).toBe('我写的');
  });

  it('names parked composing minutes when refused with 404 or 409', { meta: { guards: ['R397.9'] } }, async () => {
    const composing = typeMinutes(edit(entryFor(day, task), { done: true }), '25', true);
    expect(lostLabels(composing.pending, composing.rawMinutes)).toEqual(['做完了', '25 分钟']);
    const afterGone = { ...composing, status: 'gone' as const, pending: {}, rawMinutes: undefined };
    expect(goneRecordFor(composing, afterGone, false, day)?.lost).toEqual(['做完了', '25 分钟']);
    const req = deferred<Task>();
    const store = createTodayStore({ get: async () => week(), put: () => req.promise }, day);
    store.show(day);
    const row = store.actions(day, task);
    row.set({ done: true }); row.compose('minutes'); row.type('minutes', '25', true);
    store.leave(); req.reject(new TaskRequestError(409)); await Promise.resolve();
    expect(store.snapshot().goneRecords?.[0]?.lost).toEqual(['做完了', '25 分钟']);
  });
});
