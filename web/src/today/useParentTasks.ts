import { useRef, useState } from 'react';
import { sendForm, type Task } from './api';
import type { FormRequest } from './form';
import { persistForm } from './parent-save';
import type { createTodayStore } from './store';

type Edit = { day: string; task?: Task };
type Store = ReturnType<typeof createTodayStore>;
type Feedback = { text: string; error?: boolean };

export const useParentTasks = (store: Store) => {
  const [enabled, enable] = useState(false);
  const [editor, setEditor] = useState<Edit>();
  const [feedback, setFeedback] = useState<Feedback>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const revision = useRef(0);
  const reset = () => { revision.current += 1; setEditor(undefined); setFeedback(undefined); };
  const open = (day: string, task?: Task) => {
    if (running.current) return;
    if (task) store.actions(day, task).close();
    reset();
    setEditor({ day, task });
  };
  const toggle = () => { if (!running.current) { reset(); enable((previous) => !previous); } };
  const submit = (request: FormRequest, deleting: boolean) =>
    submitParentSave({ running, revision, setBusy, setFeedback, setEditor, store }, request, deleting, editor?.task?.id);
  return { enabled, editor, feedback, busy, open, toggle, reset, submit };
};

type SaveAccess = {
  running: { current: boolean };
  revision: { current: number };
  setBusy: (busy: boolean) => void;
  setFeedback: (status: Feedback) => void;
  setEditor: (editor: Edit | undefined) => void;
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
    const result = await persistForm(access.store.waitForTask, sendForm, request, id);
    if (result === 'saved') refreshAfterForm(access.store, request, id);
    if (revision === access.revision.current) reportResult(access, result, deleting);
  } catch {
    if (revision === access.revision.current) {
      access.setFeedback({ text: deleting ? '没有删掉。请再试一次。' : '没有保存好。请再试一次。', error: true });
    }
  } finally {
    access.running.current = false;
    access.setBusy(false);
  }
};

const refreshAfterForm = (store: Store, { payload }: FormRequest, id?: string) =>
  store.refresh(id && 'day' in payload ? { id, day: payload.day, scope: payload.scope } : undefined);

const reportResult = (access: SaveAccess, result: 'saved' | 'blocked', deleting: boolean) => {
  if (result === 'blocked') {
    access.setFeedback({ text: '先把没保存的内容保存好。', error: true });
    return;
  }
  access.setEditor(undefined);
  access.setFeedback({ text: deleting ? '已删除，以前的记录还在。' : '已保存。' });
};

export type ParentTasks = ReturnType<typeof useParentTasks>;
