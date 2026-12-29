import { expect, it } from 'vitest';
import { TaskRequestError } from './api';
import { day, task } from './fixtures.test-helper';
import { addTaskButtonId, canEditTask, editTaskButtonId, parentFailure, returnFocusId } from './parent-review';

it('treats missing edit and delete targets as terminal while other errors stay retryable',
  { meta: { guards: ['R387.3'] } }, () => {
    expect(parentFailure(new TaskRequestError(404), false, task.id)).toEqual({ text: '这个任务这天已经没有了。', error: true, missing: true });
    expect(parentFailure(new TaskRequestError(409), true, task.id)).toMatchObject({ missing: true });
    expect(parentFailure(new TaskRequestError(400, 'no_days'), false, task.id)).toEqual({ text: '这样改以后没有一天有这个任务，请换一下日子。', error: true });
    expect(parentFailure(new TaskRequestError(400, 'no_days'), false)).toEqual({ text: '这样改以后没有一天有这个任务，请换一下日子。', error: true });
    expect(parentFailure(new TaskRequestError(404), false)).toEqual({ text: '没有保存好。请再试一次。', error: true });
    expect(parentFailure(new TaskRequestError(500), true, task.id)).toEqual({ text: '没有删掉。请再试一次。', error: true });
  });

it('returns focus to the current edit button after loading or to add when the task is absent',
  { meta: { guards: ['R387.4'] } }, () => {
    const target = { day, taskId: task.id };
    expect(returnFocusId(target, day, 'loading', [])).toBeUndefined();
    expect(returnFocusId(target, day, 'ready', [task])).toBe(editTaskButtonId(day, task.id));
    expect(returnFocusId(target, day, 'ready', [])).toBe(addTaskButtonId);
    expect(returnFocusId({ day }, day, 'loading', [])).toBe(addTaskButtonId);
    expect(returnFocusId(target, '2026-12-29', 'ready', [task])).toBeUndefined();
  });

it('requires a ready week before opening an existing task',
  { meta: { guards: ['R387.5'] } }, () => {
    expect(([undefined, 'loading', 'failed', 'ready'] as const).map(canEditTask))
      .toEqual([false, false, false, true]);
  });
