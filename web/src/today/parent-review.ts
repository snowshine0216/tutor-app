import { TaskRequestError, type Task } from './api';
import type { Load } from './store';
import { goneMessage } from './view';

export type FocusReturn = { day: string; taskId?: string };
export const addTaskButtonId = 'today-add-task';
export const editTaskButtonId = (day: string, id: string) => `today-edit-${day}-${id}`;
export const canEditTask = (load?: Load) => load === 'ready';

export const returnFocusId = (target: FocusReturn, day: string, load: Load | undefined, tasks: readonly Task[]) => {
  if (day !== target.day) return undefined;
  if (!target.taskId) return addTaskButtonId;
  if (!load || load === 'loading') return undefined;
  if (canEditTask(load) && tasks.some(({ id }) => id === target.taskId)) return editTaskButtonId(day, target.taskId);
  return addTaskButtonId;
};

const noDaysMessage = '这样改以后没有一天有这个任务，请换一下日子。';

export const parentFailure = (error: unknown, deleting: boolean, id?: string) => {
  if (error instanceof TaskRequestError && error.status === 400 && error.code === 'no_days') {
    return { text: noDaysMessage, error: true };
  }
  if (id && error instanceof TaskRequestError && (error.status === 404 || error.status === 409)) {
    return { text: goneMessage, error: true, missing: true };
  }
  return { text: deleting ? '没有删掉。请再试一次。' : '没有保存好。请再试一次。', error: true };
};
