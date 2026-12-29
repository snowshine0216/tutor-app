import { describe, expect, it } from 'vitest';
import {
  calendarTitle, countedDays, monthGrid, rangeDays, shiftByZoom, shiftMonth, weeksForDays, zoomStep,
} from './dates';
import { localDay } from '../today/days';

describe('calendar dates', () => {
  it('zooms out from day to week to month and back, clamped at both ends', { meta: { guards: ['R396.1'] } }, () => {
    expect(zoomStep('day', -1)).toBe('week');
    expect(zoomStep('week', -1)).toBe('month');
    expect(zoomStep('month', -1)).toBe('month');
    expect(zoomStep('month', 1)).toBe('week');
    expect(zoomStep('week', 1)).toBe('day');
    expect(zoomStep('day', 1)).toBe('day');
  });

  it('shifts months from the 31st to the last day of a shorter month without skipping a month', { meta: { guards: ['R396.2'] } }, () => {
    expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftMonth('2028-01-31', 1)).toBe('2028-02-29');
    expect(shiftMonth('2026-03-31', -1)).toBe('2026-02-28');
    expect(shiftMonth('2028-03-31', -1)).toBe('2028-02-29');
    expect(shiftMonth('2026-05-31', -1)).toBe('2026-04-30');
    expect(shiftMonth('2026-03-31', 1)).toBe('2026-04-30');
    expect(shiftMonth('2026-12-31', 1)).toBe('2027-01-31');
    expect(shiftMonth('2027-01-31', -1)).toBe('2026-12-31');
    expect(shiftMonth('2027-01-15', -1)).toBe('2026-12-15');
  });

  it('shifts day, week and month by zoom level across year and leap-day boundaries', () => {
    expect(shiftByZoom('2026-12-31', 'day', 1)).toBe('2027-01-01');
    expect(shiftByZoom('2028-02-28', 'day', 1)).toBe('2028-02-29');
    expect(shiftByZoom('2026-12-28', 'week', 1)).toBe('2027-01-04');
    expect(shiftByZoom('2027-01-04', 'week', -1)).toBe('2026-12-28');
    expect(shiftByZoom('2028-01-31', 'month', 1)).toBe('2028-02-29');
    expect(shiftByZoom('2028-02-29', 'month', 1)).toBe('2028-03-29');
  });

  it('builds 5-week and 6-week Monday-first grids for Monday-start, Sunday-start and leap months', { meta: { guards: ['R396.3'] } }, () => {
    const cases: [string, number, string, string][] = [
      ['2026-02-15', 35, '2026-01-26', '2026-03-01'],
      ['2027-02-10', 35, '2027-02-01', '2027-03-07'],
      ['2026-11-15', 42, '2026-10-26', '2026-12-06'],
      ['2028-02-29', 35, '2028-01-31', '2028-03-05'],
      ['2026-12-28', 35, '2026-11-30', '2027-01-03'],
    ];
    for (const [anchor, len, first, last] of cases) {
      const grid = monthGrid(anchor);
      expect([grid.length, grid[0], grid.at(-1)]).toEqual([len, first, last]);
    }
    expect(monthGrid('2028-02-29')).toContain('2028-02-29');
    expect(weeksForDays(monthGrid('2026-12-28'))).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  });

  it('excludes grey days and future days when computing counted days', { meta: { guards: ['R396.4'] } }, () => {
    const dec2026 = monthGrid('2026-12-15');
    const counted = countedDays(dec2026, '2026-12-15', 'month', '2026-12-15');
    expect(counted[0]).toBe('2026-12-01');
    expect(counted.at(-1)).toBe('2026-12-15');
    expect(counted).toHaveLength(15);

    const week = rangeDays('2026-12-28', 'week');
    expect(countedDays(week, '2026-12-30', 'week', '2026-12-28')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30',
    ]);
    expect(countedDays(week, '2026-12-20', 'week', '2026-12-28')).toEqual([]);
  });

  it('formats titles for day, week across year change and month views', () => {
    expect(calendarTitle('2026-12-28', '2026-12-28', 'day', rangeDays('2026-12-28', 'day'))).toBe('今天 · 12月28日 星期一');
    expect(calendarTitle('2026-12-27', '2026-12-28', 'day', rangeDays('2026-12-27', 'day'))).toBe('12月27日 星期日');
    expect(calendarTitle('2026-12-28', '2026-12-28', 'week', rangeDays('2026-12-28', 'week'))).toBe('12月28日 – 1月3日');
    expect(calendarTitle('2026-12-28', '2026-12-28', 'month', rangeDays('2026-12-28', 'month'))).toBe('2026年12月');
  });

  it('does not skip or duplicate days across a DST spring-forward or fall-back boundary', () => {
    const original = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const spring = localDay(new Date('2026-03-08T12:00:00-04:00'));
      expect([spring, shiftByZoom(spring, 'day', 1), shiftByZoom(spring, 'month', -1)]).toEqual(['2026-03-08', '2026-03-09', '2026-02-08']);
      expect(rangeDays(spring, 'week')).toEqual(['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08']);
      expect(localDay(new Date('2026-11-01T00:30:00-04:00'))).toBe('2026-11-01');
      expect(localDay(new Date('2026-11-01T01:30:00-05:00'))).toBe('2026-11-01');
      const novGrid = monthGrid('2026-11-01');
      expect(novGrid.filter((d) => d === '2026-11-01')).toHaveLength(1);
    } finally {
      if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
    }
  });

  it('uses the device date rather than UTC at 07:30 in Asia/Singapore and late evening in New York', { meta: { guards: ['R396.33'] } }, () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = 'Asia/Singapore';
      expect(localDay(new Date('2026-12-29T07:30:00+08:00'))).toBe('2026-12-29');
      process.env.TZ = 'America/New_York';
      expect(localDay(new Date('2026-12-28T23:30:00-05:00'))).toBe('2026-12-28');
    } finally {
      if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
    }
  });
});
