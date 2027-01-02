import { sendForm, type Task } from './api';
import type { FormDraft, FormRequest } from './form';
import { OnwardAlreadySavedError, sendIdempotentForm, type LastSubmittedForm } from './parent-idempotency';
import { parentFailure } from './parent-review';
import { persistForm } from './parent-save';
import type { ParentNotice } from './unsaved';
import { newClientUuid } from './write-meta';

export type ParentFeedback = { text: string; error?: boolean; missing?: boolean };
type ParentSaveJob = {
  key: string;
  day: string;
  request: FormRequest;
  deleting: boolean;
  draft: FormDraft;
  task?: Task;
  fromNotice?: boolean;
  clientId?: string;
  lastSubmitted?: LastSubmittedForm;
};
type ParentSaveStore = {
  snapshot: () => { day: string; visible: boolean; dayShown?: boolean };
  lockTask: (id: string) => (() => void) | undefined;
  waitForTask: (id: string) => Promise<boolean>;
  refresh: (affected?: { id: string; day: string; scope: 'day' | 'onward' }) => void;
  notifyRenamed?: (r: { oldId: string; newId: string; day: string; scope: 'day' | 'onward'; title?: string }) => void;
  addParentNotice: (notice: ParentNotice) => void;
  dismissParentNotice: (key: string) => void;
  lockParentNotice?: (key: string, taskId?: string, title?: string) => (() => void) | undefined;
};
type StillHere = { here: boolean; same: boolean };
export type ParentSaveAccess = {
  running: { current: boolean };
  revision: { current: number };
  mounted: { current: boolean };
  setBusy: (busy: boolean) => void;
  setFeedback: (status: ParentFeedback) => void;
  close: (taskId?: string) => void;
  onRefused?: (notice: ParentNotice) => void;
  onSubmitted?: (info: LastSubmittedForm) => void;
  onBackgroundSettle?: () => void;
  store: ParentSaveStore;
};

const SUBMITTED_FIELDS = ['title', 'detail', 'subject', 'startDay', 'repeat', 'weekdays', 'endDay', 'scope', 'sectionId'] as const;
const submittedValue = (draft: FormDraft, key: (typeof SUBMITTED_FIELDS)[number]): unknown => {
  if (key === 'title') return draft.title.trim();
  if (key === 'endDay') return draft.repeat === 'none' ? null : draft.endDay || null;
  if (key === 'weekdays') return draft.repeat === 'weekly' ? [...draft.weekdays].sort((a, b) => a - b) : [];
  return draft[key];
};
export const differsFromSubmitted = (draft: FormDraft, last?: LastSubmittedForm): boolean => {
  if (!last) return false;
  const payload = last.request.payload as Record<string, unknown>;
  return SUBMITTED_FIELDS.some((k) => payload[k] !== undefined && JSON.stringify(submittedValue(draft, k)) !== JSON.stringify(payload[k]));
};
const titleOf = (job: ParentSaveJob) => job.draft.title.trim() || job.task?.title || '';

const noticeFor = (job: ParentSaveJob, flags: { missing?: boolean; blocked?: boolean }): ParentNotice => ({
  key: job.key,
  day: job.day,
  title: titleOf(job),
  deleting: job.deleting,
  missing: Boolean(flags.missing),
  blocked: Boolean(flags.blocked),
  task: job.task,
  draft: job.draft,
  clientId: job.clientId,
  lastSubmitted: job.lastSubmitted,
});

const refreshAfterForm = (store: ParentSaveStore, { payload }: FormRequest, id?: string) =>
  store.refresh(id && 'day' in payload ? { id, day: payload.day, scope: payload.scope } : undefined);

const sendWhenSaved = async (access: ParentSaveAccess, job: ParentSaveJob, send: typeof sendForm) => {
  const response: { editedId?: string } = {};
  const clientId = job.clientId ?? newClientUuid();
  const record = (next: LastSubmittedForm) => { job.lastSubmitted = next; access.onSubmitted?.(next); };
  const result = await persistForm(access.store.waitForTask, async (form) => {
    const saved = job.deleting ? await send(form) : await sendIdempotentForm(send, form, clientId, job.lastSubmitted, record);
    if (form.method === 'PATCH') response.editedId = saved.id;
  }, job.request, job.task?.id);
  return { result, editedId: response.editedId };
};

const onScreen = (store: ParentSaveStore, day: string) => {
  const state = store.snapshot();
  return state.visible && state.dayShown !== false && state.day === day;
};

const reportResult = (
  access: ParentSaveAccess, job: ParentSaveJob, stay: StillHere, result: 'saved' | 'blocked', editedId?: string,
) => {
  if (result === 'blocked') {
    const notice = noticeFor(job, { blocked: true });
    if (stay.here) { access.setFeedback({ text: '先把没保存的内容保存好。', error: true }); access.onRefused?.(notice); }
    else if (stay.same) access.onBackgroundSettle?.();
    if (!stay.here || job.fromNotice) access.store.addParentNotice(notice);
    return;
  }
  access.store.dismissParentNotice(job.key);
  if (!stay.here) { if (stay.same) access.onBackgroundSettle?.(); return; }
  access.close(editedId);
  access.setFeedback({ text: job.deleting ? '已删除，以前的记录还在。' : '已保存。' });
};

const failureOf = (error: unknown, job: ParentSaveJob): ParentFeedback =>
  (error instanceof OnwardAlreadySavedError ? { text: error.message, error: true } : parentFailure(error, job.deleting, job.task?.id));

const reportError = (access: ParentSaveAccess, job: ParentSaveJob, stay: StillHere, error: unknown) => {
  const failure = failureOf(error, job);
  const notice = noticeFor(job, { missing: Boolean(failure.missing) });
  if (error instanceof OnwardAlreadySavedError) access.store.refresh();
  if (failure.missing) refreshAfterForm(access.store, job.request, job.task?.id);
  if (stay.here) { access.setFeedback(failure); access.onRefused?.(notice); }
  else if (stay.same) access.onBackgroundSettle?.();
  if (!stay.here || job.fromNotice) access.store.addParentNotice(notice);
};

const stayOf = (access: ParentSaveAccess, revision: number, day: string): StillHere => {
  const same = revision === access.revision.current;
  return { here: same && onScreen(access.store, day), same };
};

const applySavedEffects = (access: ParentSaveAccess, job: ParentSaveJob, editedId?: string) => {
  refreshAfterForm(access.store, job.request, job.task?.id);
  if (!editedId || !job.task || !('day' in job.request.payload)) return;
  const title = titleOf(job);
  if (editedId !== job.task.id || title !== job.task.title) {
    access.store.notifyRenamed?.({
      oldId: job.task.id, newId: editedId, day: job.request.payload.day, scope: job.request.payload.scope, title,
    });
  }
};

const runSave = async (access: ParentSaveAccess, job: ParentSaveJob, send: typeof sendForm) => {
  const revision = access.revision.current;
  access.running.current = true;
  access.setBusy(true);
  access.setFeedback({ text: job.deleting ? '正在删除…' : '正在保存…' });
  try {
    const { result, editedId } = await sendWhenSaved(access, job, send);
    if (result === 'saved') applySavedEffects(access, job, editedId);
    reportResult(access, job, stayOf(access, revision, job.day), result, editedId);
  } catch (error) {
    reportError(access, job, stayOf(access, revision, job.day), error);
  } finally {
    access.running.current = false;
    if (access.mounted.current) access.setBusy(false);
  }
};

export const submitParentSave = async (access: ParentSaveAccess, job: ParentSaveJob, send = sendForm) => {
  if (access.running.current) return;
  const id = job.task?.id;
  const release = access.store.lockParentNotice
    ? access.store.lockParentNotice(job.key, id, titleOf(job))
    : id ? access.store.lockTask(id) : undefined;
  if ((access.store.lockParentNotice || id) && !release) return;
  try { await runSave(access, job, send); }
  finally { release?.(); }
};
