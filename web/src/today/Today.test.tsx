import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Calendar } from './Calendar';
import { TaskCard } from './TaskCard';
import { TaskSection } from './TaskSection';
import { day, task } from './fixtures.test-helper';

const noop = () => undefined;
const actions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, retry: noop };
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
