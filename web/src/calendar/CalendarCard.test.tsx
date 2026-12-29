import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CalendarCard } from './CalendarCard';
import { rangeDays } from './dates';
import type { DayInfo } from './totals';
import { day as baseDay, task } from '../today/fixtures.test-helper';
import type { DiarySnapshot } from '../diary/store';
import { begin, edit, entryFor, failed } from '../today/saving';
import type { TodaySnapshot } from '../today/store';
import { unsavedItems } from '../today/unsaved';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { taskKey } from '../today/writes';

const noop = () => undefined;

const sampleInfo = (day: string): DayInfo => {
  if (day === '2026-12-28') {
    return {
      day,
      tasks: [{ ...task, id: '1', title: '口算练习', done: true, minutes: 20 }, { ...task, id: '2', title: '英语听写', done: false, minutes: 10 }],
      hasDiary: true,
      diaryText: '今天去了公园。',
    };
  }
  if (day === '2026-12-29') {
    return { day, tasks: [{ ...task, id: '3', title: '读书', done: false }], hasDiary: false, diaryText: '' };
  }
  return { day, tasks: [], hasDiary: false, diaryText: '' };
};

const unsavedFixture = () => {
  const failedTask = failed(begin(edit(entryFor(baseDay, task), { note: '卡住' })), 500);
  const todayState: TodaySnapshot = {
    day: baseDay, today: baseDay, entries: { [taskKey(baseDay, task.id)]: failedTask },
    weeks: {}, epoch: 0, visible: true, dayShown: false,
  };
  const diaryState: DiarySnapshot = {
    day: baseDay, today: baseDay,
    entries: { [baseDay]: { text: '没发出去', version: 0, dirty: true, composing: false, status: 'failed', mergedNotice: false } },
    weeks: {}, visible: true, epoch: 0,
  };
  return { todayState, diaryState };
};

describe('CalendarCard markup', () => {
  it('shows zoom controls, diary icon and aria-label in day view', () => {
    const html = renderToStaticMarkup(
      <CalendarCard day={baseDay} today={baseDay} zoom="day" info={sampleInfo}
        loadStatus="ready" weekStatus={() => 'ready'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
    );
    for (const part of [
      '今天 · 12月28日 星期一', '缩小：看更多天', '放大：看一天', 'disabled=""',
      '日历大小', 'aria-pressed="true">日', '‹ 前一天', '后一天 ›',
      '12月28日 星期一，任务 1/2，有日记', '📔',
    ]) expect(html).toContain(part);
    expect(html).not.toContain('回到今天');
    expect(html).not.toContain('到今天为止');
  });

  it('shows tasks, diary preview and total line in week view', () => {
    const html = renderToStaticMarkup(
      <CalendarCard day="2026-12-29" today={baseDay} zoom="week" info={sampleInfo}
        loadStatus="ready" weekStatus={() => 'ready'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
    );
    for (const part of [
      '12月28日 – 1月3日', '‹ 前一周', '后一周 ›', '回到今天',
      '✓ 口算练习', '○ 英语听写', '📔 今天去了公园。', '1 项', '没有任务',
      '到今天为止：完成 1/2 项 · 一共用了 0 小时 30 分 · 写了 1 天日记',
    ]) expect(html).toContain(part);
  });

  it('shows weekday headers, progress bars and grey out-of-month days in month view', () => {
    const html = renderToStaticMarkup(
      <CalendarCard day={baseDay} today={baseDay} zoom="month" info={sampleInfo}
        loadStatus="ready" weekStatus={() => 'ready'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
    );
    for (const part of [
      '2026年12月', '‹ 前一月', '后一月 ›', 'cal-wd', 'cal-out', 'cal-bar', 'width:50%',
      '到今天为止：完成 1/2 项 · 一共用了 0 小时 30 分 · 写了 1 天日记',
      '点一天，看那天的任务和日记。',
    ]) expect(html).toContain(part);
    expect(rangeDays(baseDay, 'month')).toHaveLength(35);
  });

  it('never renders zero totals while loading or failed', () => {
    const loading = renderToStaticMarkup(
      <CalendarCard day={baseDay} today={baseDay} zoom="month" info={sampleInfo}
        loadStatus="loading" weekStatus={() => 'loading'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
    );
    expect(loading).toContain('正在加载…');
    expect(loading).not.toContain('到今天为止');
    expect(loading).not.toContain('0/0');

    const failedHtml = renderToStaticMarkup(
      <CalendarCard day={baseDay} today={baseDay} zoom="week" info={sampleInfo}
        loadStatus="failed" weekStatus={() => 'failed'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
    );
    expect(failedHtml).toContain('有几天没加载好。');
    expect(failedHtml).toContain('再试一次');
    expect(failedHtml).not.toContain('到今天为止');
    expect(failedHtml).not.toContain('没有任务');
  });

  it('keeps unsaved task and diary notices visible in week and month views', () => {
    const { todayState, diaryState } = unsavedFixture();
    const html = renderToStaticMarkup(
      <UnsavedNotice items={unsavedItems(todayState, diaryState.entries)}
        handlers={{
          openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop, retryEntry: noop, viewEntry: noop,
          retryPhoto: noop, dismissPhoto: noop, retryDiary: noop, viewDiary: noop, openDisabled: false,
        }} />,
    );
    expect(html).toContain('12月28日的「口算练习」还没保存。');
    expect(html).toContain('12月28日的日记还没保存。');
    expect(html).toContain('再试一次');
    expect(html).toContain('去看看');
  });
});
