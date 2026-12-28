import { useEffect, useRef, useState } from 'react';
import type { Task } from './api';
import { mondayOf } from './days';
import type { FormDraft, FormRequest } from './form';
import { canEditTask, type FocusReturn } from './parent-review';
import { submitParentSave, type ParentFeedback } from './parent-submit';
import type { createTodayStore } from './store';
import type { ParentNotice } from './unsaved';

type Edit = { day: string; task?: Task; draft?: FormDraft; noticeKey?: string; fromNotice?: boolean; openId: number };
type Store = ReturnType<typeof createTodayStore>;
type Position = { editor?: Edit; focusReturn?: FocusReturn };

const openIds = { current: 0 };
const nextId = () => { openIds.current += 1; return openIds.current; };
const keptFeedback: ParentFeedback = { text: '上次没保存好的内容还在这里。' };

const useParentPosition = () => {
  const [{ editor, focusReturn }, setPosition] = useState<Position>({});
  const [feedback, setFeedback] = useState<ParentFeedback>();
  const revision = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; revision.current += 1; };
  }, []);
  const reset = (position: Position = {}, nextFeedback?: ParentFeedback) => {
    revision.current += 1; setPosition(position); setFeedback(nextFeedback);
  };
  const close = (taskId = editor?.task?.id) => {
    if (editor) reset({ focusReturn: { day: editor.day, taskId } });
  };
  return { editor, focusReturn, feedback, setFeedback, revision, mounted, nextId, close, reset, clearFocus: () => setPosition({}) };
};

const makeSubmit = (store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean }, setBusy: (b: boolean) => void) =>
  (request: FormRequest, deleting: boolean, draft: FormDraft) => {
    const editor = view.editor;
    if (!editor) return Promise.resolve();
    const key = editor.noticeKey ?? (editor.task ? `edit/${editor.day}/${editor.task.id}/${editor.openId}` : `add/${editor.day}/${editor.openId}`);
    return submitParentSave({ ...view, running, setBusy, store }, {
      key, day: editor.day, request, deleting, draft, task: editor.task, fromNotice: editor.fromNotice,
    });
  };

const openNoticeEditor = (
  view: ReturnType<typeof useParentPosition>, running: { current: boolean }, dirty: boolean, enable: (v: boolean) => void,
) => (notice: ParentNotice) => {
  if (running.current || dirty) return;
  enable(true);
  view.reset({ editor: { day: notice.day, task: notice.task, draft: notice.draft, noticeKey: notice.key, fromNotice: true, openId: view.nextId() } });
};

const openTaskEditor = (store: Store, view: ReturnType<typeof useParentPosition>, day: string, task?: Task) => {
  if (!task) { view.reset({ editor: { day, openId: view.nextId() } }); return; }
  store.actions(day, task).close();
  const kept = store.snapshot().parentNotices?.findLast((n) => n.day === day && n.task?.id === task.id);
  if (kept) {
    view.reset({ editor: { day, task: kept.task ?? task, draft: kept.draft, noticeKey: kept.key, fromNotice: true, openId: view.nextId() } }, keptFeedback);
    return;
  }
  view.reset({ editor: { day, task, openId: view.nextId() } });
};

export const useParentTasks = (store: Store) => {
  const [enabled, enable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const running = useRef(false);
  const view = useParentPosition();
  const open = (day: string, task?: Task) => {
    if (running.current || (task && !canEditTask(store.snapshot().weeks[mondayOf(day)]?.load))) return;
    openTaskEditor(store, view, day, task);
  };
  const toggle = () => { if (!running.current) { view.reset(); enable((previous) => !previous); } };
  return {
    enabled, busy, dirty, setDirty, open, toggle,
    openNotice: openNoticeEditor(view, running, dirty, enable),
    submit: makeSubmit(store, view, running, setBusy), ...view,
  };
};

export type ParentTasks = ReturnType<typeof useParentTasks>;
