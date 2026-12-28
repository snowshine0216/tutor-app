import { sendForm, type Task } from './api';
import type { FormDraft, FormRequest } from './form';
import { parentFailure } from './parent-review';
import { persistForm } from './parent-save';
import type { ParentNotice } from './unsaved';

export type ParentFeedback = { text: string; error?: boolean; missing?: boolean };
type ParentSaveJob = {
  key: string;
  day: string;
  request: FormRequest;
  deleting: boolean;
  draft: FormDraft;
  task?: Task;
  fromNotice?: boolean;
};
type ParentSaveStore = {
  lockTask: (id: string) => (() => void) | undefined;
  waitForTask: (id: string) => Promise<boolean>;
  refresh: (affected?: { id: string; day: string; scope: 'day' | 'onward' }) => void;
  addParentNotice: (notice: ParentNotice) => void;
  dismissParentNotice: (key: string) => void;
};
export type ParentSaveAccess = {
  running: { current: boolean };
  revision: { current: number };
  mounted: { current: boolean };
  setBusy: (busy: boolean) => void;
  setFeedback: (status: ParentFeedback) => void;
  close: (taskId?: string) => void;
  store: ParentSaveStore;
};

const noticeFor = (job: ParentSaveJob, flags: { missing?: boolean; blocked?: boolean }): ParentNotice => ({
  key: job.key,
  day: job.day,
  title: job.draft.title.trim() || job.task?.title || '',
  deleting: job.deleting,
  missing: Boolean(flags.missing),
  blocked: Boolean(flags.blocked),
  task: job.task,
  draft: job.draft,
});

const refreshAfterForm = (store: ParentSaveStore, { payload }: FormRequest, id?: string) =>
  store.refresh(id && 'day' in payload ? { id, day: payload.day, scope: payload.scope } : undefined);

const sendWhenSaved = async (store: ParentSaveStore, request: FormRequest, send: typeof sendForm, id?: string) => {
  const response: { editedId?: string } = {};
  const result = await persistForm(store.waitForTask, async (form) => {
    const saved = await send(form);
    if (form.method === 'PATCH') response.editedId = saved.id;
  }, request, id);
  return { result, editedId: response.editedId };
};

const reportResult = (
  access: ParentSaveAccess, job: ParentSaveJob, stillHere: boolean, result: 'saved' | 'blocked', editedId?: string,
) => {
  if (result === 'blocked') {
    if (stillHere) access.setFeedback({ text: '先把没保存的内容保存好。', error: true });
    if (!stillHere || job.fromNotice) access.store.addParentNotice(noticeFor(job, { blocked: true }));
    return;
  }
  access.store.dismissParentNotice(job.key);
  if (!stillHere) return;
  access.close(editedId);
  access.setFeedback({ text: job.deleting ? '已删除，以前的记录还在。' : '已保存。' });
};

const reportError = (access: ParentSaveAccess, job: ParentSaveJob, stillHere: boolean, error: unknown) => {
  const failure = parentFailure(error, job.deleting, job.task?.id);
  if (failure.missing) refreshAfterForm(access.store, job.request, job.task?.id);
  if (stillHere) access.setFeedback(failure);
  if (!stillHere || job.fromNotice) access.store.addParentNotice(noticeFor(job, { missing: Boolean(failure.missing) }));
};

const runSave = async (access: ParentSaveAccess, job: ParentSaveJob, send: typeof sendForm) => {
  const revision = access.revision.current;
  const stillHere = () => revision === access.revision.current;
  access.running.current = true;
  access.setBusy(true);
  access.setFeedback({ text: job.deleting ? '正在删除…' : '正在保存…' });
  try {
    const { result, editedId } = await sendWhenSaved(access.store, job.request, send, job.task?.id);
    if (result === 'saved') refreshAfterForm(access.store, job.request, job.task?.id);
    reportResult(access, job, stillHere(), result, editedId);
  } catch (error) {
    reportError(access, job, stillHere(), error);
  } finally {
    access.running.current = false;
    if (access.mounted.current) access.setBusy(false);
  }
};

export const submitParentSave = async (access: ParentSaveAccess, job: ParentSaveJob, send = sendForm) => {
  if (access.running.current) return;
  const id = job.task?.id;
  const release = id ? access.store.lockTask(id) : undefined;
  if (id && !release) return;
  try { await runSave(access, job, send); }
  finally { release?.(); }
};
