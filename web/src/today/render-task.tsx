import type { Dispatch, SetStateAction } from 'react';
import { stopIfRecordingTask, type useDictationControl } from '../dictation/useDictation';
import type { Task, TaskSection } from './api';
import { mondayOf } from './days';
import { canEditTask, editTaskButtonId } from './parent-review';
import { ParentForm } from './ParentForm';
import type { TodaySnapshot } from './store';
import { TaskCard } from './TaskCard';
import { hasSavingNotice } from './unsaved';
import type { ParentTasks } from './useParentTasks';
import type { usePhotoCheck } from './usePhotoCheck';
import type { DragHandleState } from './useTaskDrag';
import type { useToday } from './useToday';
import { taskKey } from './writes';

export type RenderTaskOpts = {
  sections?: readonly TaskSection[];
  onCheck?: (task: Task) => void;
  onUncheck?: (task: Task) => void;
  bindDrag?: (task: Task) => DragHandleState;
};

type View = ReturnType<typeof useToday>;
type Dictation = ReturnType<typeof useDictationControl>;
export type Expanded = Readonly<Record<string, boolean>>;
export type Expand = Dispatch<SetStateAction<Expanded>>;

const photoControls = (state: TodaySnapshot, store: View['store'], check: ReturnType<typeof usePhotoCheck>, task: Task, key: string) => {
  const confirm = check.confirmTarget?.day === state.day && check.confirmTarget.id === task.id
    ? { photo: check.confirmTarget.photo, onConfirm: () => void check.open(state.day, task.id, check.confirmTarget!.photo, true), onCancel: check.cancelConfirm }
    : undefined;
  return {
    state: state.photos?.[key], held: state.heldPhotos?.[key], checkMessage: state.checkMessages?.[key],
    confirmCheck: confirm, checking: check.checkingDay === state.day,
    actions: { ...store.photoActions(state.day, task), check: (p: { name: string; url: string }) => void check.open(state.day, task.id, p) },
  };
};

const editControl = (state: TodaySnapshot, task: Task, parent: ParentTasks, dictation: Dictation) => ({
  id: editTaskButtonId(state.day, task.id),
  disabled: parent.busy || !canEditTask(state.weeks[mondayOf(state.day)]?.load) || Boolean(state.lockedIds?.has(task.id)) || hasSavingNotice(state, state.day, task.id),
  open: () => { stopIfRecordingTask(dictation, state.day, task.id); parent.open(state.day, task); },
});

const dragFor = (state: TodaySnapshot, task: Task, goneNote: boolean, opts?: RenderTaskOpts) => {
  const raw = opts?.bindDrag?.(task);
  if (!raw) return undefined;
  return { ...raw, disabled: raw.disabled || Boolean(state.lockedIds?.has(task.id)) || goneNote };
};

const cardActions = (
  store: View['store'], day: string, task: Task, open: boolean, expand: Expand, dictation: Dictation, opts?: RenderTaskOpts,
) => {
  const key = taskKey(day, task.id);
  const write = store.actions(day, task);
  const toggle = () => { store.cancelCheck(); if (open) { write.close(); stopIfRecordingTask(dictation, day, task.id); } expand((prev) => ({ ...prev, [key]: !open })); };
  const set: typeof write.set = (patch) => { if (patch.done === true) opts?.onCheck?.(task); if (patch.done === false) opts?.onUncheck?.(task); write.set(patch); };
  return { ...write, toggle, set };
};

export const renderTask = (
  { state, store }: View, expanded: Expanded, expand: Expand, task: Task,
  parent: ParentTasks, check: ReturnType<typeof usePhotoCheck>, dictation: Dictation, opts?: RenderTaskOpts,
) => {
  const key = taskKey(state.day, task.id);
  if (parent.editor?.day === state.day && parent.editor.task?.id === task.id) {
    return <ParentForm key={parent.editor.openId} day={state.day} task={parent.editor.task} parent={parent} sections={opts?.sections} />;
  }
  const entry = state.entries[key];
  const open = expanded[key] ?? entry?.status === 'gone-note';
  const edit = parent.enabled && entry?.status !== 'gone-note' ? editControl(state, task, parent, dictation) : undefined;
  return <TaskCard key={key} task={task} entry={entry} open={open} photo={photoControls(state, store, check, task, key)}
    actions={cardActions(store, state.day, task, open, expand, dictation, opts)} locked={state.lockedIds?.has(task.id)}
    edit={edit} drag={dragFor(state, task, entry?.status === 'gone-note', opts)} />;
};
