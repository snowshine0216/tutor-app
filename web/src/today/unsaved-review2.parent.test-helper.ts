import { expect } from 'vitest';
import { deferred, task as baseTask } from './fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from './form';
import { isFormDirty } from './unsaved';
import type { ParentTasks } from './useParentTasks';
import { taskKey } from './writes';
import { days, settlePut, typeAction, type ParentFlight, type World } from './unsaved-review2.test-helper';

type FetchMock = { mockImplementationOnce: (fn: () => Promise<Response>) => void };

const reportDraft = (api: ParentTasks, draft: FormDraft) => {
  (api as unknown as { reportDraft?: (d: FormDraft) => void }).reportDraft?.(draft);
};

const dropReplacedExpected = (w: World, key?: string) => {
  if (!key) return;
  const noticed = w.store.snapshot().parentNotices?.some((n) => n.key === key);
  const inFlight = w.parentFlights.some((f) => f.key === key);
  if (!noticed && !inFlight) w.expectedParents.delete(key);
};

const reopenNotice = (w: World, api: ParentTasks, pick: (n: number) => number, day: string) => {
  const notices = w.store.snapshot().parentNotices ?? [];
  const kept = notices[pick(notices.length)]!;
  if (kept.day !== day) dropReplacedExpected(w, w.openDraft?.key);
  w.store.select(kept.day);
  api.openNotice(kept);
  w.openDraft = { day: kept.day, isEdit: Boolean(kept.task), key: kept.key, draft: kept.draft, refused: false };
  reportDraft(w.parent.render(), kept.draft);
};

const openParent = (w: World, pick: (n: number) => number) => {
  const api = w.parent.render();
  if (api.busy || api.editor) return;
  const day = w.store.snapshot().day;
  const notices = w.store.snapshot().parentNotices ?? [];
  if (pick(4) === 0 && notices.length > 0 && !api.dirty) { reopenNotice(w, api, pick, day); return; }
  const isEdit = pick(2) === 1;
  if (isEdit && w.store.snapshot().lockedIds?.has(baseTask.id)) return;
  api.open(day, isEdit ? baseTask : undefined);
  const opened = w.parent.render();
  if (!opened.editor) return;
  const draft = opened.editor.draft ?? formFor(day, isEdit ? baseTask : undefined);
  w.openDraft = { day, isEdit, key: opened.editor.noticeKey, draft, refused: false };
  reportDraft(opened, draft);
};

const editParent = (w: World, pick: (n: number) => number) => {
  const api = w.parent.render();
  if (!api.editor || api.busy || !w.openDraft) return;
  w.seq += 1;
  const base = formFor(w.openDraft.day, w.openDraft.isEdit ? baseTask : undefined);
  const draft: FormDraft = pick(5) === 0
    ? base
    : w.openDraft.isEdit ? { ...w.openDraft.draft, detail: `说明${w.seq}` } : { ...w.openDraft.draft, title: `任务${w.seq}` };
  w.openDraft.draft = draft;
  reportDraft(api, draft);
  if (w.openDraft.key && w.expectedParents.has(w.openDraft.key)) {
    w.expectedParents.set(w.openDraft.key, { text: w.openDraft.isEdit ? draft.detail : draft.title, isEdit: w.openDraft.isEdit });
  }
};

const submitParent = (w: World, fetchMock: FetchMock) => {
  const api = w.parent.render();
  if (!api.editor || api.busy || !w.openDraft) return;
  const { day, isEdit, draft } = w.openDraft;
  const built = buildRequest(draft, day, isEdit ? baseTask : undefined);
  if (!built.request) return;
  const key = api.editor.noticeKey ?? (isEdit ? `edit/${day}/${baseTask.id}/${api.editor.openId}` : `add/${day}/${api.editor.openId}`);
  const text = isEdit ? draft.detail : draft.title;
  w.openDraft.key = key;
  const gate = deferred<Response>();
  const flight: ParentFlight = { key, text, day, isEdit, sent: false, finished: false, gate, done: Promise.resolve() };
  fetchMock.mockImplementationOnce(() => { flight.sent = true; return gate.promise; });
  flight.done = api.submit(built.request, false, draft).finally(() => { flight.finished = true; });
  w.parentFlights.push(flight);
  w.expectedParents.set(key, { text, isEdit });
};

const settleParent = async (w: World, pick: (n: number) => number) => {
  const ready = w.parentFlights.filter((f) => f.sent && !f.finished);
  if (!ready.length) return;
  const flight = ready[pick(ready.length)]!;
  w.parentFlights = w.parentFlights.filter((f) => f !== flight);
  const mode = pick(3);
  if (mode === 0) {
    w.expectedParents.delete(flight.key);
    flight.gate.resolve({ ok: true, status: 200, json: async () => ({ id: baseTask.id }) } as Response);
    await flight.done;
    if (w.openDraft?.key === flight.key && !w.parent.render().editor) w.openDraft = undefined;
    return;
  }
  const status = mode === 1 ? 500 : (pick(2) ? 404 : 409);
  flight.gate.resolve({ ok: false, status, json: async () => ({ code: 'err' }) } as Response);
  await flight.done;
  if (!w.parent.render().editor) w.openDraft = undefined;
  else if (w.openDraft?.key === flight.key) w.openDraft.refused = true;
};

const autoDayMove = (w: World, pick: (n: number) => number) => {
  const prevDay = w.store.snapshot().day;
  const open = w.openDraft;
  const editor = w.parent.render().editor;
  const beforeNotices = (w.store.snapshot().parentNotices ?? []).length;
  w.store.show(days[pick(days.length)]!);
  if (w.store.snapshot().day === prevDay) return;
  if (open && editor && !w.parentFlights.some((f) => !f.finished)) {
    const key = open.key ?? (open.isEdit ? `edit/${open.day}/${baseTask.id}/${editor.openId}` : `add/${open.day}/${editor.openId}`);
    const dirty = isFormDirty(open.draft, open.day, open.isEdit ? baseTask : undefined);
    if (dirty || open.refused) w.expectedParents.set(key, { text: open.isEdit ? open.draft.detail : open.draft.title, isEdit: open.isEdit });
    else if (!editor.fromNotice) expect((w.store.snapshot().parentNotices ?? []).length).toBe(beforeNotices);
    expect(w.parent.render().editor).toBeUndefined();
  }
  w.openDraft = undefined;
};

const manualDaySelect = (w: World, pick: (n: number) => number) => {
  const target = days[pick(days.length)]!;
  if (target === w.store.snapshot().day) return;
  dropReplacedExpected(w, w.openDraft?.key);
  w.parent.render().reset();
  w.openDraft = undefined;
  w.store.select(target);
};

const deleteRemote = (w: World, pick: (n: number) => number) => {
  const delKey = taskKey(days[pick(days.length)]!, baseTask.id);
  if (w.server.get(delKey)?.note === w.chosen.get(delKey)) w.chosen.delete(delKey);
  w.server.delete(delKey);
};

export const stepWorld = async (w: World, action: number, pick: (n: number) => number, fetchMock: FetchMock) => {
  if (action <= 2 || action === 13) { typeAction(w, action, pick); return; }
  if (action === 3) { w.store.suspend(); return; }
  if (action === 4) { autoDayMove(w, pick); return; }
  if (action === 5) { manualDaySelect(w, pick); return; }
  if (action === 6) { settlePut(w, pick); return; }
  if (action === 8) { deleteRemote(w, pick); return; }
  if (action === 9) { openParent(w, pick); return; }
  if (action === 10) { editParent(w, pick); return; }
  if (action === 11) { submitParent(w, fetchMock); return; }
  await settleParent(w, pick);
};
