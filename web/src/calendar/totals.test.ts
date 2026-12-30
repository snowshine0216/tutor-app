import { describe, expect, it } from 'vitest';
import type { DiarySnapshot } from '../diary/store';
import type { TodaySnapshot } from '../today/store-state';
import { begin, edit, entryFor, failed } from '../today/saving';
import { day as baseDay, task } from '../today/fixtures.test-helper';
import { taskKey } from '../today/writes';
import { computeTotals, dayAriaLabel, dayInfoFor, formatTotals, rangeLoadStatus } from './totals';

const emptyToday = (overrides: Partial<TodaySnapshot> = {}): TodaySnapshot => ({
  day: baseDay, today: baseDay, entries: {}, weeks: {}, epoch: 0, visible: true, ...overrides,
});
const emptyDiary = (overrides: Partial<DiarySnapshot> = {}): DiarySnapshot => ({
  day: baseDay, today: baseDay, entries: {}, weeks: {}, visible: true, epoch: 0, ...overrides,
});
const optimisticFixture = () => {
  const doneEntry = edit(entryFor('2026-12-28', { ...task, id: 'a' }), { done: true, minutes: 45 });
  const goneEntry = failed(begin(edit(entryFor('2026-12-28', { ...task, id: 'b', title: '已删' }), { note: '字' })), 409);
  const todayState = emptyToday({
    weeks: { '2026-12-28': { load: 'ready', data: { days: [
      { day: '2026-12-28', tasks: [{ ...task, id: 'a' }, { ...task, id: 'c', done: true, minutes: 30 }] },
      { day: '2026-12-29', tasks: [{ ...task, id: 'd', done: true, minutes: 90 }] },
    ] } } },
    entries: { [taskKey('2026-12-28', 'a')]: doneEntry, [taskKey('2026-12-28', 'b')]: goneEntry },
  });
  const diaryState = emptyDiary({
    weeks: { '2026-12-28': { load: 'ready' } },
    entries: {
      '2026-12-28': { text: '今天很好', version: 1, dirty: true, composing: false, status: 'saving', mergedNotice: false },
      '2026-12-29': { text: '   ', version: 1, dirty: false, composing: false, status: 'saved', mergedNotice: false },
    },
  });
  return (d: string) => dayInfoFor(todayState, diaryState, d);
};

describe('calendar totals and loading status', () => {
  it('counts optimistic unconfirmed edits immediately and ignores deleted or gone-note entries', { meta: { guards: ['R396.5'] } }, () => {
    const info = optimisticFixture();
    const totals = computeTotals(['2026-12-28', '2026-12-29'], '2026-12-28', 'week', '2026-12-28', info);
    expect(totals).toEqual({ done: 2, total: 2, minutes: 75, diaryDays: 1, future: false });
    expect(formatTotals(totals)).toBe('到今天为止：完成 2/2 项 · 一共用了 1 小时 15 分 · 写了 1 天日记');
    expect(dayAriaLabel(info('2026-12-28'))).toBe('12月28日 星期一，任务 2/2，有日记');
    expect(dayAriaLabel(info('2026-12-29'))).toBe('12月29日 星期二，任务 1/1');
  });

  it('excludes grey adjacent-month days in month totals and shows future message when wholly future', () => {
    const todayState = emptyToday({ weeks: {
      '2026-11-30': { load: 'ready', data: { days: [{ day: '2026-11-30', tasks: [{ ...task, done: true, minutes: 50 }] }] } },
      '2026-12-07': { load: 'ready', data: { days: [] } },
    } });
    const diaryState = emptyDiary({
      weeks: { '2026-11-30': { load: 'ready' }, '2026-12-07': { load: 'ready' } },
      entries: { '2026-11-30': { text: '上月日记', version: 1, dirty: false, composing: false, status: 'saved', mergedNotice: false } },
    });
    const info = (d: string) => dayInfoFor(todayState, diaryState, d);
    expect(computeTotals(['2026-11-30', '2026-12-01'], '2026-12-10', 'month', '2026-12-10', info)).toEqual({ done: 0, total: 0, minutes: 0, diaryDays: 0, future: false });
    expect(formatTotals(computeTotals(['2027-01-01'], '2026-12-28', 'month', '2027-01-01', info))).toBe('还没到呢。');
  });

  it('reports loading or failed when any task or diary week is missing, loading or failed', { meta: { guards: ['R396.6'] } }, () => {
    const days = ['2026-12-21', '2026-12-28'];
    const ready = { load: 'ready' as const };
    expect(rangeLoadStatus(days, emptyToday({ weeks: { '2026-12-21': ready, '2026-12-28': { load: 'loading' } } }), emptyDiary({ weeks: { '2026-12-21': ready, '2026-12-28': ready } })).status).toBe('loading');
    expect(rangeLoadStatus(days, emptyToday({ weeks: { '2026-12-21': { load: 'failed' }, '2026-12-28': { load: 'loading' } } }), emptyDiary({ weeks: { '2026-12-21': ready, '2026-12-28': { load: 'failed' } } }))).toEqual({
      status: 'failed', failedTaskWeeks: ['2026-12-21'], failedDiaryWeeks: ['2026-12-28'],
    });
    expect(rangeLoadStatus(days, emptyToday({ weeks: { '2026-12-21': ready, '2026-12-28': ready } }), emptyDiary({ weeks: { '2026-12-21': ready, '2026-12-28': ready } })).status).toBe('ready');
  });

  it('reports failed when a diary week failed to load while all task weeks are ready', { meta: { guards: ['R397.42'] } }, () => {
    const ready = { load: 'ready' as const };
    expect(rangeLoadStatus(
      ['2026-12-28'],
      emptyToday({ weeks: { '2026-12-28': ready } }),
      emptyDiary({ weeks: { '2026-12-28': { load: 'failed' } } }),
    )).toEqual({
      status: 'failed', failedTaskWeeks: [], failedDiaryWeeks: ['2026-12-28'],
    });
  });

  it('advances today midnight crossing cleanly without losing records', () => {
    const todayState = emptyToday({ weeks: { '2026-12-28': { load: 'ready', data: { days: [
      { day: '2026-12-28', tasks: [{ ...task, id: 'a', done: true, minutes: 20 }] },
      { day: '2026-12-29', tasks: [{ ...task, id: 'b', done: false, minutes: 10 }] },
    ] } } } });
    const info = (d: string) => dayInfoFor(todayState, emptyDiary({ weeks: { '2026-12-28': { load: 'ready' } } }), d);
    expect(computeTotals(['2026-12-28', '2026-12-29'], '2026-12-28', 'week', '2026-12-28', info)).toEqual({ done: 1, total: 1, minutes: 20, diaryDays: 0, future: false });
    expect(computeTotals(['2026-12-28', '2026-12-29'], '2026-12-29', 'week', '2026-12-28', info)).toEqual({ done: 1, total: 2, minutes: 30, diaryDays: 0, future: false });
  });
});
