import type { Task } from './api';
import { addDays, weekdayIndex } from './days';

type Scope = 'day' | 'onward';
type TextFields = Pick<Task, 'title' | 'detail' | 'subject'>;
type Schedule = Pick<Task, 'repeat' | 'weekdays' | 'endDay'>;
type AddFields = TextFields & Schedule & { startDay: string; id?: string; sectionId?: string | null };
type DeleteFields = { day: string; scope: Scope };
type EditFields = DeleteFields & Partial<TextFields & Schedule> & { newId?: string; sectionId?: string | null };

export type FormDraft = Omit<AddFields, 'endDay' | 'sectionId'> & { endDay: string; scope: Scope; sectionId: string | null };
export type FormErrors = Partial<Record<keyof FormDraft, string>>;
export type FormRequest =
  | { method: 'POST'; url: string; payload: AddFields | DeleteFields }
  | { method: 'PATCH'; url: string; payload: EditFields };
type Result = { request?: FormRequest; errors?: FormErrors };

export const formFor = (day: string, task?: Task, defaultSectionId: string | null = null): FormDraft => ({
  title: task?.title ?? '',
  detail: task?.detail ?? '',
  subject: task?.subject ?? 'other',
  startDay: task?.startDay ?? day,
  repeat: task?.repeat ?? 'none',
  weekdays: task?.repeat === 'weekly' ? [...task.weekdays] : [weekdayIndex(day) + 1],
  endDay: task?.endDay ?? '',
  scope: task && task.repeat !== 'none' ? 'day' : 'onward',
  sectionId: task?.sectionId ?? defaultSectionId ?? null,
});

const MAX_DAY = '2099-12-31';
const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && addDays(day, 0) === day && day <= MAX_DAY;
const dayError = (day: string, fallback: string) => day && day > MAX_DAY ? '日期不能晚于 2099-12-31。' : fallback;

const normalizeSchedule = (draft: FormDraft): Schedule => ({
  repeat: draft.repeat,
  weekdays: draft.repeat === 'weekly' ? [1, 2, 3, 4, 5, 6, 7].filter((day) => draft.weekdays.includes(day)) : [],
  endDay: draft.repeat === 'none' ? null : draft.endDay || null,
});

const scheduleChanged = (task: Task, next: Schedule) =>
  task.repeat !== next.repeat || task.endDay !== next.endDay || task.weekdays.join(',') !== next.weekdays.join(',');

const textErrors = ({ title, detail }: TextFields): FormErrors => ({
  ...(!title ? { title: '请填任务。' } : title.length > 60 ? { title: '任务最多 60 个字。' } : {}),
  ...(detail.length > 200 ? { detail: '说明最多 200 个字。' } : {}),
});

const reachesWeekday = (start: string, end: string, weekdays: number[]) =>
  weekdays.some((day) => addDays(start, (day - 1 - weekdayIndex(start) + 7) % 7) <= end);

const scheduleErrors = (start: string, { repeat, weekdays, endDay }: Schedule): FormErrors => {
  if (!validDay(start)) return { startDay: dayError(start, '请选择日期。') };
  if (repeat === 'weekly' && !weekdays.length) return { weekdays: '请至少选一天。' };
  if (endDay === null) return {};
  if (!validDay(endDay) || endDay < start) return { endDay: dayError(endDay, '请选开始当天或以后的日期。') };
  const allowed = repeat === 'weekdays' ? [1, 2, 3, 4, 5] : weekdays;
  if ((repeat === 'weekly' || repeat === 'weekdays') && !reachesWeekday(start, endDay, allowed)) {
    return { endDay: repeat === 'weekdays' ? '请让日期范围包含至少一个工作日。' : '请选一个包含所选星期的结束日期。' };
  }
  return {};
};

const addTask = (draft: FormDraft, text: TextFields, schedule: Schedule, force: readonly string[]): Result => {
  const errors = { ...textErrors(text), ...scheduleErrors(draft.startDay, schedule) };
  if (Object.keys(errors).length) return { errors };
  const sectionField = draft.sectionId !== null || force.includes('sectionId') ? { sectionId: draft.sectionId } : {};
  return { request: { method: 'POST', url: '/api/tasks', payload: { ...text, ...schedule, startDay: draft.startDay, ...sectionField } } };
};

const hasAny = (keys: readonly string[], targets: readonly string[]) => targets.some((k) => keys.includes(k));

const textChanges = (old: Task, next: TextFields, force: readonly string[]) => ({
  ...(next.title !== old.title || force.includes('title') ? { title: next.title } : {}),
  ...(next.detail !== old.detail || force.includes('detail') ? { detail: next.detail } : {}),
  ...(next.subject !== old.subject || force.includes('subject') ? { subject: next.subject } : {}),
});

const urlFor = (task: Task) => `/api/tasks/${encodeURIComponent(task.id)}`;

const editTask = (draft: FormDraft, day: string, task: Task, text: TextFields, schedule: Schedule, force: readonly string[]): Result => {
  const scope = task.repeat === 'none' ? 'onward' : draft.scope;
  const forceSchedule = scope === 'onward' && hasAny(force, ['repeat', 'weekdays', 'endDay']);
  const changingSchedule = scope === 'onward' && (scheduleChanged(task, schedule) || forceSchedule);
  const start = day > task.startDay ? day : task.startDay;
  const errors = { ...textErrors(text), ...(changingSchedule ? scheduleErrors(start, schedule) : {}) };
  if (Object.keys(errors).length) return { errors };
  const sectionChange = draft.sectionId !== (task.sectionId ?? null) || force.includes('sectionId') ? { sectionId: draft.sectionId } : {};
  const changed = { ...textChanges(task, text, force), ...sectionChange, ...(changingSchedule ? schedule : {}) };
  const empty = !Object.keys(changed).length;
  if (empty && !force.length) return {};
  // After an unconfirmed try the form must hear from the server before it closes, also when nothing seems to have changed.
  return { request: { method: 'PATCH', url: urlFor(task), payload: { day, scope, ...(empty ? { title: text.title } : changed) } } };
};

export const buildRequest = (draft: FormDraft, day: string, task?: Task, forceKeys: readonly string[] = []): Result => {
  const text = { title: draft.title.trim(), detail: draft.detail, subject: draft.subject };
  const schedule = normalizeSchedule(draft);
  return task ? editTask(draft, day, task, text, schedule, forceKeys) : addTask(draft, text, schedule, forceKeys);
};

export const buildDelete = (task: Task, day: string, scope: Scope): FormRequest => ({
  method: 'POST', url: urlFor(task) + '/delete', payload: { day, scope: task.repeat === 'none' ? 'day' : scope },
});
