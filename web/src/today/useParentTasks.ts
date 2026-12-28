import { useRef, useState } from 'react';
import { sendForm, type Task } from './api';
import { mondayOf } from './days';
import type { FormRequest } from './form';
import { canEditTask, parentFailure, type FocusReturn } from './parent-review';
import { persistForm } from './parent-save';
import type { createTodayStore } from './store';

type Edit = { day: string; task?: Task };
type Store = ReturnType<typeof createTodayStore>;
type Feedback = { text: string; error?: boolean; missing?: boolean };
type Position = { editor?: Edit; focusReturn?: FocusReturn };

const useParentPosition = () => {
  const [{ editor, focusReturn }, setPosition] = useState<Position>({});
  const [feedback, setFeedback] = useState<Feedback>();
  const revision = useRef(0);
  const reset = (position: Position = {}) => { revision.current += 1; setPosition(position); setFeedback(undefined); };
  const close = (taskId = editor?.task?.id) => {
    if (editor) reset({ focusReturn: { day: editor.day, taskId } });
  };
  return { editor, focusReturn, feedback, setFeedback, revision, close, reset, clearFocus: () => setPosition({}) };
};

export const useParentTasks = (store: Store) => {
  const [enabled, enable] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const view = useParentPosition();
  const open = (day: string, task?: Task) => {
    if (running.current || (task && !canEditTask(store.snapshot().weeks[mondayOf(day)]?.load))) return;
    if (task) store.actions(day, task).close();
    view.reset({ editor: { day, task } });
  };
  const toggle = () => { if (!running.current) { view.reset(); enable((previous) => !previous); } };
  const submit = (request: FormRequest, deleting: boolean) =>
    submitParentSave({ ...view, running, setBusy, store }, request, deleting, view.editor?.task?.id);
  return { enabled, busy, open, toggle, submit, ...view };
};

type SaveAccess = {
  running: { current: boolean };
  revision: { current: number };
  setBusy: (busy: boolean) => void;
  setFeedback: (status: Feedback) => void;
  close: (taskId?: string) => void;
  store: Store;
};

const submitParentSave = async (access: SaveAccess, request: FormRequest, deleting: boolean, id?: string) => {
  if (access.running.current) return;
  const release = id ? access.store.lockTask(id) : undefined;
  if (id && !release) return;
  try { await runParentSave(access, request, deleting, id); }
  finally { release?.(); }
};

const runParentSave = async (access: SaveAccess, request: FormRequest, deleting: boolean, id?: string) => {
  const revision = access.revision.current;
  access.running.current = true;
  access.setBusy(true);
  access.setFeedback({ text: deleting ? '正在删除…' : '正在保存…' });
  try {
    const { result, editedId } = await sendWhenSaved(access.store, request, id);
    if (result === 'saved') refreshAfterForm(access.store, request, id);
    if (revision === access.revision.current) reportResult(access, result, deleting, editedId);
  } catch (error) {
    const failure = parentFailure(error, deleting, id);
    if (failure.missing) refreshAfterForm(access.store, request, id);
    if (revision === access.revision.current) access.setFeedback(failure);
  } finally {
    access.running.current = false;
    access.setBusy(false);
  }
};

const sendWhenSaved = async (store: Store, request: FormRequest, id?: string) => {
  const response: { editedId?: string } = {};
  const result = await persistForm(store.waitForTask, async (form) => {
    const saved = await sendForm(form);
    if (form.method === 'PATCH') response.editedId = saved.id;
  }, request, id);
  return { result, editedId: response.editedId };
};

const refreshAfterForm = (store: Store, { payload }: FormRequest, id?: string) =>
  store.refresh(id && 'day' in payload ? { id, day: payload.day, scope: payload.scope } : undefined);

const reportResult = (access: SaveAccess, result: 'saved' | 'blocked', deleting: boolean, editedId?: string) => {
  if (result === 'blocked') {
    access.setFeedback({ text: '先把没保存的内容保存好。', error: true });
    return;
  }
  access.close(editedId);
  access.setFeedback({ text: deleting ? '已删除，以前的记录还在。' : '已保存。' });
};

export type ParentTasks = ReturnType<typeof useParentTasks>;
