import { expect, type Page } from '@playwright/test';

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export const noSideScroll = async (page: Page) => {
  expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
};

export const tapSizesOk = async (page: Page) => {
  const small = await page.locator('.cal-sq, .cal-seg button, .today-day').evaluateAll((els) =>
    els.filter((el) => { const r = el.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).length);
  expect(small).toBe(0);
};

export const addTask = async (page: Page, title: string, startDay: string, repeat: 'none' | 'daily' = 'none', endDay?: string) => {
  const res = await page.request.post('/api/tasks', { data: { title, repeat, startDay, endDay, subject: 'math' } });
  expect(res.ok()).toBe(true);
  return (await res.json() as { id: string }).id;
};

type ApiTask = { done: boolean; minutes: number | null };
type ApiDay = { day: string; tasks: ApiTask[] };
type ApiDiary = { day: string; text: string };

export const rangeSummary = async (page: Page, from: string, to: string) => {
  const [tasksRes, diaryRes] = await Promise.all([
    page.request.get(`/api/tasks?from=${from}&to=${to}`),
    page.request.get(`/api/diary?from=${from}&to=${to}`),
  ]);
  expect(tasksRes.ok() && diaryRes.ok()).toBe(true);
  const { days } = await tasksRes.json() as { days: ApiDay[] };
  const diaries = ((await diaryRes.json()) as { days: ApiDiary[] }).days;
  const tasks = days.flatMap((d) => d.tasks);
  const mins = tasks.reduce((sum, t) => sum + (t.minutes ?? 0), 0);
  const done = tasks.filter((t) => t.done).length;
  const diaryDays = diaries.filter((d) => d.text.trim().length > 0).length;
  return `到今天为止：完成 ${done}/${tasks.length} 项 · 一共用了 ${Math.floor(mins / 60)} 小时 ${mins % 60} 分 · 写了 ${diaryDays} 天日记`;
};

export const dayAriaFromApi = async (page: Page, day: string, labelPrefix: string) => {
  const [tasksRes, diaryRes] = await Promise.all([
    page.request.get(`/api/tasks?from=${day}&to=${day}`),
    page.request.get(`/api/diary?from=${day}&to=${day}`),
  ]);
  expect(tasksRes.ok() && diaryRes.ok()).toBe(true);
  const tasks = ((await tasksRes.json()) as { days: ApiDay[] }).days[0]?.tasks ?? [];
  const diaries = ((await diaryRes.json()) as { days: ApiDiary[] }).days;
  const hasDiary = diaries.some((d) => d.day === day && d.text.trim().length > 0);
  return `${labelPrefix}，任务 ${tasks.filter((t) => t.done).length}/${tasks.length}${hasDiary ? '，有日记' : ''}`;
};

export const bubbleFromApi = async (page: Page, day: string) => {
  const res = await page.request.get(`/api/tasks?from=${day}&to=${day}`);
  expect(res.ok()).toBe(true);
  const tasks = ((await res.json()) as { days: ApiDay[] }).days[0]?.tasks ?? [];
  const done = tasks.filter((t) => t.done).length;
  if (!tasks.length) return '今天没有任务。';
  return done === tasks.length ? /今天的任务都做完啦/ : `今天有 ${tasks.length} 件事，已经做完 ${done} 件。`;
};
