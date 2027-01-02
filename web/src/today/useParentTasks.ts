import { useEffect, useRef, useState } from 'react';
import type { Task } from './api';
import { mondayOf } from './days';
import type { FormDraft, FormRequest } from './form';
import type { LastSubmittedForm } from './parent-idempotency';
import { canEditTask, type FocusReturn } from './parent-review';
import { differsFromSubmitted, submitParentSave, type ParentFeedback } from './parent-submit';
import type { createTodayStore } from './store';
import { hasSavingNotice, isFormDirty, sameFormDraft, type ParentNotice } from './unsaved';
import { newClientUuid } from './write-meta';

type Edit = { day: string; task?: Task; sectionId?: string | null; draft?: FormDraft; noticeKey?: string; fromNotice?: boolean; openId: number; clientId: string; lastSubmitted?: LastSubmittedForm };
type Store = ReturnType<typeof createTodayStore>;
type Position = { editor?: Edit; focusReturn?: FocusReturn };
type KeptDraft = { openId: number; draft: FormDraft };
type KeptRefused = { openId: number; notice: ParentNotice };

const openIds = { current: 0 };
const nextId = () => { openIds.current += 1; return openIds.current; };
const keptFeedback: ParentFeedback = { text: '上次没保存好的内容还在这里。' };
const editorKey = (editor: Edit) =>
  editor.noticeKey ?? (editor.task ? `edit/${editor.day}/${editor.task.id}/${editor.openId}` : `add/${editor.day}/${editor.openId}`);

type KeptSubmitted = { openId: number; info: LastSubmittedForm };

const shouldKeepDraft = (editor: Edit, draft: FormDraft, lastSubmitted?: LastSubmittedForm) => {
  if (editor.fromNotice && editor.draft && sameFormDraft(draft, editor.draft)) return false;
  return isFormDirty(draft, editor.day, editor.task, editor.sectionId ?? null)
    || differsFromSubmitted(draft, lastSubmitted)
    || Boolean(editor.fromNotice && editor.draft && !sameFormDraft(draft, editor.draft));
};

const editorNotice = (editor: Edit, keptDraft?: KeptDraft, refused?: KeptRefused, keptSub?: KeptSubmitted): ParentNotice | undefined => {
  const kept = keptDraft?.openId === editor.openId ? keptDraft.draft : undefined;
  const base = refused?.openId === editor.openId ? refused.notice : undefined;
  const lastSubmitted = keptSub?.openId === editor.openId ? keptSub.info : editor.lastSubmitted;
  if (base) {
    const nextDraft = kept ?? base.draft;
    return { ...base, title: nextDraft.title.trim() || editor.task?.title || base.title || '新任务', draft: nextDraft, clientId: editor.clientId, lastSubmitted };
  }
  const draft = kept ?? editor.draft;
  if (!draft || !shouldKeepDraft(editor, draft, lastSubmitted)) return undefined;
  return {
    key: editorKey(editor), day: editor.day, title: draft.title.trim() || editor.task?.title || '新任务',
    deleting: false, missing: false, blocked: false, task: editor.task, draft, clientId: editor.clientId, lastSubmitted,
  };
};

const useParentRefs = () => {
  const editorRef = useRef<Edit | undefined>(undefined);
  const draftRef = useRef<KeptDraft | undefined>(undefined);
  const refusedRef = useRef<KeptRefused | undefined>(undefined);
  const submittedRef = useRef<KeptSubmitted | undefined>(undefined);
  const reportDraft = useRef((draft: FormDraft) => {
    if (editorRef.current) draftRef.current = { openId: editorRef.current.openId, draft };
  }).current;
  const onRefused = useRef((notice: ParentNotice) => {
    if (editorRef.current) refusedRef.current = { openId: editorRef.current.openId, notice };
  }).current;
  const onSubmitted = useRef((info: LastSubmittedForm) => {
    if (editorRef.current) submittedRef.current = { openId: editorRef.current.openId, info };
  }).current;
  const clear = (editor?: Edit) => { editorRef.current = editor; draftRef.current = undefined; refusedRef.current = undefined; submittedRef.current = undefined; };
  return { editorRef, draftRef, refusedRef, submittedRef, reportDraft, onRefused, onSubmitted, clear };
};

const useParentPosition = () => {
  const [{ editor, focusReturn }, setPosition] = useState<Position>({});
  const [feedback, setFeedback] = useState<ParentFeedback>();
  const revision = useRef(0);
  const mounted = useRef(true);
  const refs = useParentRefs();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; revision.current += 1; }; }, []);
  const reset = (position: Position = {}, nextFeedback?: ParentFeedback) => {
    revision.current += 1; refs.clear(position.editor); setPosition(position); setFeedback(nextFeedback);
  };
  const close = (taskId = refs.editorRef.current?.task?.id ?? editor?.task?.id) => {
    const active = refs.editorRef.current ?? editor;
    if (active) reset({ focusReturn: { day: active.day, taskId } });
  };
  const clearFocus = () => { refs.clear(); setPosition({}); };
  return { editor, focusReturn, feedback, setFeedback, revision, mounted, nextId, close, reset, clearFocus, ...refs };
};

const leaveEditor = (
  store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean },
  opts: { nextDay?: string; resetWhenEmpty?: boolean; unmount?: boolean },
) => {
  const editor = view.editorRef.current;
  if (editor && opts.nextDay !== undefined && editor.day === opts.nextDay) return;
  if (!editor) { if (opts.resetWhenEmpty && !opts.unmount) view.reset(); return; }
  const notice = running.current ? undefined : editorNotice(editor, view.draftRef.current, view.refusedRef.current, view.submittedRef.current);
  if (notice) store.addParentNotice(notice);
  if (opts.unmount) { view.revision.current += 1; view.clear(); } else view.reset();
};

const useAutoDayNotice = (store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean }) => {
  const lastAutoDay = useRef(store.snapshot().autoDay ?? 0);
  useEffect(() => store.subscribe(() => {
    const state = store.snapshot();
    const next = state.autoDay ?? 0;
    if (next === lastAutoDay.current) return;
    lastAutoDay.current = next;
    leaveEditor(store, view, running, { nextDay: state.day });
  }), [store]);
  useEffect(() => () => leaveEditor(store, view, running, { unmount: true }), [store]);
};

const makeSubmit = (store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean }, setBusy: (b: boolean) => void) =>
  (request: FormRequest, deleting: boolean, draft: FormDraft) => {
    const editor = view.editorRef.current ?? view.editor;
    if (!editor) return Promise.resolve();
    const lastSubmitted = view.submittedRef.current?.openId === editor.openId ? view.submittedRef.current.info : editor.lastSubmitted;
    const access = { ...view, running, setBusy, store, onRefused: view.onRefused, onSubmitted: view.onSubmitted, onBackgroundSettle: () => view.reset() };
    return submitParentSave(access, {
      key: editorKey(editor), day: editor.day, request, deleting, draft, task: editor.task,
      fromNotice: editor.fromNotice, clientId: editor.clientId, lastSubmitted,
    });
  };

const openNoticeEditor = (
  store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean }, dirty: boolean, enable: (v: boolean) => void,
) => (notice: ParentNotice) => {
  const active = view.editorRef.current;
  if (running.current || dirty || store.snapshot().savingNoticeKeys?.has(notice.key)) return;
  if (active && editorKey(active) === notice.key) return;
  store.cancelCheck(); leaveEditor(store, view, running, {});
  const fresh = store.snapshot().parentNotices?.find((n) => n.key === notice.key) ?? notice;
  enable(true);
  view.reset({ editor: {
    day: fresh.day, task: fresh.task, draft: fresh.draft, noticeKey: fresh.key,
    fromNotice: true, openId: view.nextId(), clientId: fresh.clientId ?? newClientUuid(), lastSubmitted: fresh.lastSubmitted,
  } });
};

const openTaskEditor = (store: Store, view: ReturnType<typeof useParentPosition>, day: string, task?: Task, sectionId: string | null = null) => {
  if (!task) { view.reset({ editor: { day, sectionId, openId: view.nextId(), clientId: newClientUuid() } }); return; }
  store.actions(day, task).close();
  const kept = store.snapshot().parentNotices?.findLast((n) => n.day === day && n.task?.id === task.id);
  if (kept) {
    view.reset({ editor: {
      day, task: kept.task ?? task, draft: kept.draft, noticeKey: kept.key,
      fromNotice: true, openId: view.nextId(), clientId: kept.clientId ?? newClientUuid(), lastSubmitted: kept.lastSubmitted,
    } }, keptFeedback);
    return;
  }
  view.reset({ editor: { day, task, openId: view.nextId(), clientId: newClientUuid() } });
};

const activeSubmitted = (view: ReturnType<typeof useParentPosition>) => {
  const active = view.editorRef.current ?? view.editor;
  if (!active) return undefined;
  return view.submittedRef.current?.openId === active.openId ? view.submittedRef.current.info : active.lastSubmitted;
};

const parentNoticeOps = (store: Store, view: ReturnType<typeof useParentPosition>, running: { current: boolean }) => ({
  openEditorKey: view.editor ? editorKey(view.editor) : undefined,
  currentDraftFor: (openId: number) => view.draftRef.current?.openId === openId ? view.draftRef.current.draft : undefined,
  currentSubmitted: () => activeSubmitted(view),
  currentNotice: () => {
    const active = view.editorRef.current ?? view.editor;
    if (!active || running.current || store.snapshot().savingNoticeKeys?.has(editorKey(active))) return undefined;
    return editorNotice(active, view.draftRef.current, view.refusedRef.current, view.submittedRef.current);
  },
  dismissOpen: (key: string) => {
    const active = view.editorRef.current;
    if (active && editorKey(active) === key && !running.current && !store.snapshot().savingNoticeKeys?.has(key)) view.reset();
  },
  leaveDay: (nextDay: string) => leaveEditor(store, view, running, { nextDay, resetWhenEmpty: true }),
  leaveForm: () => leaveEditor(store, view, running, { resetWhenEmpty: true }),
});

const taskBlocked = (state: ReturnType<Store['snapshot']>, day: string, task: Task) =>
  !canEditTask(state.weeks[mondayOf(day)]?.load) || Boolean(state.lockedIds?.has(task.id)) || hasSavingNotice(state, day, task.id);

export const useParentTasks = (store: Store) => {
  const [enabled, enable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const running = useRef(false);
  const view = useParentPosition();
  useAutoDayNotice(store, view, running);
  const open = (day: string, task?: Task, sectionId: string | null = null) => {
    if (running.current || (task && taskBlocked(store.snapshot(), day, task))) return;
    store.cancelCheck(); leaveEditor(store, view, running, {}); openTaskEditor(store, view, day, task, sectionId);
  };
  const toggle = () => { if (!running.current) { store.cancelCheck(); leaveEditor(store, view, running, { resetWhenEmpty: true }); enable((previous) => !previous); } };
  return {
    enabled, busy, dirty, setDirty, open, toggle,
    ...parentNoticeOps(store, view, running), openNotice: openNoticeEditor(store, view, running, dirty, enable),
    submit: makeSubmit(store, view, running, setBusy), ...view,
  };
};

export type ParentTasks = ReturnType<typeof useParentTasks>;
