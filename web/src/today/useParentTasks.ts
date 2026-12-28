import { useEffect, useRef, useState } from 'react';
import type { Task } from './api';
import { mondayOf } from './days';
import type { FormDraft, FormRequest } from './form';
import { canEditTask, type FocusReturn } from './parent-review';
import { submitParentSave, type ParentFeedback } from './parent-submit';
import type { createTodayStore } from './store';
import type { ParentNotice } from './unsaved';
import { taskKey } from './writes';

type Edit = { day: string; task?: Task; draft?: FormDraft; noticeKey?: string; openId: number };
type Store = ReturnType<typeof createTodayStore>;
type Position = { editor?: Edit; focusReturn?: FocusReturn };

const openIds = { current: 0 };
const nextId = () => { openIds.current += 1; return openIds.current; };

const useParentPosition = () => {
  const [{ editor, focusReturn }, setPosition] = useState<Position>({});
  const [feedback, setFeedback] = useState<ParentFeedback>();
  const revision = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; revision.current += 1; };
  }, []);
  const reset = (position: Position = {}) => { revision.current += 1; setPosition(position); setFeedback(undefined); };
  const close = (taskId = editor?.task?.id) => {
    if (editor) reset({ focusReturn: { day: editor.day, taskId } });
  };
  return { editor, focusReturn, feedback, setFeedback, revision, mounted, nextId, close, reset, clearFocus: () => setPosition({}) };
};

const makeSubmit = (store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean }, setBusy: (b: boolean) => void) =>
  (request: FormRequest, deleting: boolean, draft: FormDraft) => {
    const editor = view.editor;
    if (!editor) return Promise.resolve();
    const key = editor.noticeKey ?? (editor.task ? taskKey(editor.day, editor.task.id) : `add/${editor.day}/${editor.openId}`);
    return submitParentSave({ ...view, running, setBusy, store }, { key, day: editor.day, request, deleting, draft, task: editor.task });
  };

const openNoticeEditor = (
  view: ReturnType<typeof useParentPosition>, running: { current: boolean }, dirty: boolean, enable: (v: boolean) => void,
) => (notice: ParentNotice) => {
  if (running.current || dirty) return;
  enable(true);
  view.reset({ editor: { day: notice.day, task: notice.task, draft: notice.draft, noticeKey: notice.key, openId: view.nextId() } });
};

export const useParentTasks = (store: Store) => {
  const [enabled, enable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const running = useRef(false);
  const view = useParentPosition();
  const open = (day: string, task?: Task) => {
    if (running.current || (task && !canEditTask(store.snapshot().weeks[mondayOf(day)]?.load))) return;
    if (task) store.actions(day, task).close();
    view.reset({ editor: { day, task, noticeKey: task ? taskKey(day, task.id) : undefined, openId: view.nextId() } });
  };
  const toggle = () => { if (!running.current) { view.reset(); enable((previous) => !previous); } };
  return {
    enabled, busy, dirty, setDirty, open, toggle,
    openNotice: openNoticeEditor(view, running, dirty, enable),
    submit: makeSubmit(store, view, running, setBusy), ...view,
  };
};

export type ParentTasks = ReturnType<typeof useParentTasks>;
