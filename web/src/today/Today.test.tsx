import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Calendar } from './Calendar';
import { TaskCard } from './TaskCard';
import { TaskSection } from './TaskSection';
import { day, task } from './fixtures.test-helper';
import { begin, edit, entryFor, failed } from './saving';
import type { TodaySnapshot } from './store';
import { activeTasks, dayTasks, todayLine } from './view';
import { taskKey } from './writes';

const noop = () => undefined;
const actions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const card = (overrides: Partial<typeof task> = {}) => renderToStaticMarkup(
  <TaskCard task={{ ...task, ...overrides }} actions={actions} open />,
);

it('renders the subject, repeat chips, description and optional summary', () => {
  const html = card({ minutes: 20, difficulty: 'easy', note: '写好了' });
  for (const text of ['数学', '每周一、三', '说明', task.detail, '20 分钟 · 简单 · 有备注']) expect(html).toContain(text);
  expect(card({ repeat: 'daily' })).toContain('每天');
  expect(card({ repeat: 'weekdays' })).toContain('周一到周五');
  expect(card({ repeat: 'none' })).not.toMatch(/🔁|不重复/);
});

it('labels the toggle, detail inputs, expanded state and calendar dates', () => {
  const html = card();
  for (const text of [
    'aria-label="标记完成：口算练习"', 'aria-pressed="false"', 'aria-expanded="true"',
    'aria-label="用时（分钟）"', 'type="text"', 'inputMode="numeric"', '备注', 'maxLength="1000"',
  ]) expect(html).toContain(text);
  expect(card({ done: true })).toContain('aria-label="取消完成：口算练习"');
  const calendar = renderToStaticMarkup(<Calendar day={day} today={day} read={(d) => d <= '2026-12-29' ? [{ ...task, done: d === day }] : []} select={noop} />);
  for (const text of ['12月28日 星期一，任务 1/1', 'aria-current="date"', 'aria-pressed="true"', '1 项']) {
    expect(calendar).toContain(text);
  }
});

it('shows a failed load with a retry instead of an empty task day', () => {
  const html = renderToStaticMarkup(<TaskSection isToday load="failed" tasks={[]} retry={noop} />);
  expect(html).toContain('没有加载出来。');
  expect(html).toContain('再试一次');
  expect(html).not.toContain('这天没有任务。');
});

it('keeps a deleted note visible without counting its task in the calendar or bubble', { meta: { guards: ['R393.1'] } }, () => {
  const { state, draft } = deletedNote();
  expect(dayTasks(state, day)).toEqual([draft]);
  const active = activeTasks(state, day);
  expect(todayLine(active)).toBe('今天没有任务。');
  const html = renderToStaticMarkup(<TaskSection isToday load="ready" tasks={active} retry={noop}>
    <TaskCard task={draft} entry={state.entries[taskKey(day, task.id)]!} actions={actions} open />
  </TaskSection>);
  expect(html).toContain('0/0');
  expect(html).toContain('这个任务这天已经没有了，你写的字还在这里。');
  expect(html).toContain('写到一半');
});

const deletedNote = () => {
  const entry = failed(begin(edit(entryFor(day, task), { note: '写到一半' })), 409);
  const state: TodaySnapshot = {
    day, today: day, entries: { [taskKey(day, task.id)]: entry },
    weeks: { [day]: { load: 'ready', data: { days: [{ day, tasks: [] }] } } }, visible: true, epoch: 0,
  };
  return { state, draft: { ...task, note: '写到一半' } };
};

it('gives a failed save the prominent error styling', { meta: { guards: ['R385.3'] } }, () => {
  const entry = failed(begin(edit(entryFor(day, task), { done: true })), 500);
  const html = renderToStaticMarkup(<TaskCard task={task} entry={entry} actions={actions} open={false} />);
  expect(html).toContain('today-save-failed');
  expect(html).toContain('没保存。');
});
