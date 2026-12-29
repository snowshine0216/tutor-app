import type { Difficulty, Task } from './api';
import { mondayOf, weekdayNames } from './days';
import { hasInvalidMinutes, hasParkedDraft, hasPending, hasSaveableChanges, overlay, type Entry } from './saving';
import type { TodaySnapshot } from './store';
import { taskKey } from './writes';

export const subjects = { chinese: '语文', math: '数学', english: '英语', other: '其他' };
export const difficulties: Record<Difficulty, string> = { easy: '简单', right: '刚好', hard: '有点难' };

export const repeatLabel = (task: Task) => {
  if (task.repeat === 'daily') return '每天';
  if (task.repeat === 'weekdays') return '周一到周五';
  if (task.repeat === 'weekly') return '每周' + task.weekdays.map((n) => weekdayNames[n - 1]).join('、');
  return '';
};

export const summary = (task: Task) => [
  task.minutes !== null && `${task.minutes} 分钟`,
  task.difficulty && difficulties[task.difficulty],
  task.note && '有备注',
  task.photos?.length && `${task.photos.length} 张照片`,
].filter(Boolean).join(' · ');

export const dayTasks = (state: TodaySnapshot, day: string): Task[] => {
  const server = state.weeks[mondayOf(day)]?.data?.days.find((row) => row.day === day)?.tasks ?? [];
  const ids = new Set(server.map(({ id }) => id));
  const remote = server.flatMap((task) => {
    const entry = state.entries[taskKey(day, task.id)];
    if (entry?.status === 'gone') return [];
    return [entry ? overlay(entry, task) : task];
  });
  const retained = Object.values(state.entries)
    .filter((entry) => entry.day === day && !ids.has(entry.base.id) && hasPending(entry))
    .map((entry) => overlay(entry));
  return [...remote, ...retained];
};

export const activeTasks = (state: TodaySnapshot, day: string, tasks = dayTasks(state, day)) =>
  tasks.filter(({ id }) => state.entries[taskKey(day, id)]?.status !== 'gone-note');

export const doneCount = (tasks: readonly Task[]) => tasks.filter((task) => task.done).length;

export const todayLine = (tasks: readonly Task[], diaryEmpty = false) => {
  const done = doneCount(tasks);
  if (!tasks.length) return '今天没有任务。';
  if (done === tasks.length) return diaryEmpty ? '今天的任务都做完啦！来写日记吧。' : '今天的任务都做完啦！';
  return `今天有 ${tasks.length} 件事，已经做完 ${done} 件。`;
};

export const goneMessage = '这个任务这天已经没有了。';

export const missingPhotoNotice = (state: TodaySnapshot, day: string): string | undefined => {
  const present = new Set(dayTasks(state, day).map(({ id }) => id));
  const hit = Object.entries(state.photos ?? {}).find(([key, st]) =>
    key.startsWith(`${day}/`) && st.missing && !present.has(key.slice(day.length + 1)));
  return hit?.[1].message;
};

export const saveMessage = (entry?: Entry) => {
  if (entry?.status === 'too_long') return '';
  if (entry?.status === 'gone-note') return entry.pending.note ? '这个任务这天已经没有了，你写的字还在这里。' : goneMessage;
  if (entry?.status === 'failed') return '没保存。';
  if (entry && (entry.sent || hasSaveableChanges(entry))) return '正在保存…';
  if (hasParkedDraft(entry)) return '没保存。';
  if (hasInvalidMinutes(entry)) return '';
  if (entry?.held.note?.startsWith('composition') || entry?.held.minutes?.startsWith('composition')) return '';
  if (entry?.status === 'saved') return '已保存';
  return '';
};
