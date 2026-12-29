import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayRange,
  daySpan,
  daysInRange,
  hasRecord,
  hasVisibleDay,
  isDay,
  isTaskOnDay,
  isValidRule,
  maskToWeekdays,
  prevDay,
  ruleMatches,
  weekdayOf,
  weekdaysToMask,
  type TaskDayRecord,
  type TaskRule,
} from './days';

const rec = (day: string, over: Partial<TaskDayRecord> = {}): TaskDayRecord => ({
  seriesId: 's1', day, done: false, minutes: null, difficulty: null, note: '', skipped: false, ...over,
});

const rule = (over: Partial<TaskRule> = {}): TaskRule => ({
  repeat: 'daily', weekdays: 0, startDay: '2026-12-01', endDay: null, ...over,
});

describe('calendar day validation and UTC arithmetic', () => {
  it('accepts real dates including leap day 2028-02-29', () => {
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('2026-12-31')).toBe(true);
    expect(isDay('2027-01-01')).toBe(true);
  });

  it('rejects impossible and malformed dates', () => {
    ['2026-02-30', '2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-1-5', '2026-12-01T00:00:00Z']
      .forEach((bad) => expect(isDay(bad), bad).toBe(false));
  });

  it('steps across month ends, year ends and leap day in UTC', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(prevDay('2027-01-01')).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(prevDay('2028-03-01')).toBe('2028-02-29');
  });

  it('computes inclusive daySpan and dayRange', () => {
    expect(daySpan('2026-12-28', '2026-12-28')).toBe(1);
    expect(daySpan('2026-12-30', '2027-01-02')).toBe(4);
    expect(dayRange('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(dayRange('2026-12-05', '2026-12-04')).toEqual([]);
  });

  it('maps weekdays 1=Monday to 7=Sunday and round-trips masks', () => {
    expect(weekdayOf('2026-12-28')).toBe(1);
    expect(weekdayOf('2027-01-03')).toBe(7);
    expect(weekdaysToMask([1, 3, 5, 7])).toBe(0b1010101);
    expect(maskToWeekdays(weekdaysToMask([7, 1, 3, 1]))).toEqual([1, 3, 7]);
  });
});

describe('repeat rules and task visibility', () => {
  it('matches none only on startDay', () => {
    const r = rule({ repeat: 'none', startDay: '2026-12-10' });
    expect(ruleMatches(r, '2026-12-09')).toBe(false);
    expect(ruleMatches(r, '2026-12-10')).toBe(true);
    expect(ruleMatches(r, '2026-12-11')).toBe(false);
  });

  it('matches daily inclusively on first and last day', () => {
    const r = rule({ repeat: 'daily', startDay: '2026-12-30', endDay: '2027-01-02' });
    expect(daysInRange(r, [], '2026-12-28', '2027-01-04'))
      .toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('matches weekdays Monday through Friday across year boundary', () => {
    const r = rule({ repeat: 'weekdays', startDay: '2026-12-31', endDay: '2027-01-05' });
    expect(daysInRange(r, [], '2026-12-31', '2027-01-05'))
      .toEqual(['2026-12-31', '2027-01-01', '2027-01-04', '2027-01-05']);
  });

  it('matches weekly selected days including leap day', () => {
    const r = rule({ repeat: 'weekly', weekdays: weekdaysToMask([2, 6]), startDay: '2028-02-25', endDay: '2028-03-04' });
    expect(daysInRange(r, [], '2028-02-25', '2028-03-04'))
      .toEqual(['2028-02-26', '2028-02-29', '2028-03-04']);
  });

  it('returns empty for a range before startDay unless a record exists', () => {
    const r = rule({ repeat: 'daily', startDay: '2026-12-20' });
    expect(daysInRange(r, [], '2026-12-01', '2026-12-19')).toEqual([]);
    const recorded = rec('2026-12-10', { note: '提前完成' });
    expect(daysInRange(r, [recorded], '2026-12-01', '2026-12-19')).toEqual(['2026-12-10']);
  });

  it('treats skipped as hidden and non-empty record as visible', () => {
    const r = rule({ repeat: 'none', startDay: '2026-12-10' });
    expect(hasRecord(rec('2026-12-05'))).toBe(false);
    expect(hasRecord(rec('2026-12-05', { note: '   \t\n ' }))).toBe(false);
    expect(hasRecord(rec('2026-12-05', { done: true }))).toBe(true);
    expect(hasRecord(rec('2026-12-05', { minutes: 10 }))).toBe(true);
    expect(hasRecord(rec('2026-12-05', { difficulty: 'hard' }))).toBe(true);
    expect(hasRecord(rec('2026-12-05', { note: 'ok' }))).toBe(true);
    expect(isTaskOnDay(r, '2026-12-10', rec('2026-12-10', { skipped: true, done: true }))).toBe(false);
    expect(isTaskOnDay(r, '2026-12-15', rec('2026-12-15', { minutes: 5 }))).toBe(true);
    expect(isTaskOnDay(r, '2026-12-15', rec('2026-12-15', { note: '   ' }))).toBe(false);
  });

  it('validates rule invariants', () => {
    expect(isValidRule(rule({ repeat: 'none', endDay: '2026-12-05' }))).toBe(false);
    expect(isValidRule(rule({ repeat: 'daily', weekdays: 1 }))).toBe(false);
    expect(isValidRule(rule({ repeat: 'weekly', weekdays: 0 }))).toBe(false);
    expect(isValidRule(rule({ repeat: 'weekly', weekdays: 0b10000000 }))).toBe(false);
    expect(isValidRule(rule({ repeat: 'daily', startDay: '2026-12-10', endDay: '2026-12-09' }))).toBe(false);
    expect(isValidRule(rule({ repeat: 'weekly', weekdays: weekdaysToMask([1, 7]), startDay: '2026-12-01', endDay: '2026-12-01' }))).toBe(true);
  });

  it('counts a day that has only a photo as visible unless skipped or before fromDay',
    { meta: { guards: ['R387.27'] } }, () => {
      const r = rule({ repeat: 'weekly', weekdays: weekdaysToMask([4]), startDay: '2028-04-10', endDay: '2028-04-12' });
      expect(hasVisibleDay(r, '2028-04-10', [], new Set())).toBe(false);
      expect(hasVisibleDay(r, '2028-04-10', [], new Set(['2028-04-11']))).toBe(true);
      expect(hasVisibleDay(r, '2028-04-10', [rec('2028-04-11', { skipped: true })], new Set(['2028-04-11']))).toBe(false);
      expect(hasVisibleDay(r, '2028-04-12', [], new Set(['2028-04-11']))).toBe(false);
    });

  it('looks past a deleted day when checking whether a rule has a visible day',
    { meta: { guards: ['R387.28'] } }, () => {
      const dailyRule = rule({ repeat: 'daily', startDay: '2028-04-10', endDay: '2028-04-12' });
      expect(hasVisibleDay(dailyRule, '2028-04-10', [rec('2028-04-10', { skipped: true })], new Set())).toBe(true);
      const weeklyRule = rule({ repeat: 'weekly', weekdays: weekdaysToMask([4]), startDay: '2028-04-10', endDay: '2028-04-23' });
      expect(hasVisibleDay(weeklyRule, '2028-04-10', [rec('2028-04-13', { skipped: true })], new Set())).toBe(true);
      expect(hasVisibleDay(weeklyRule, '2028-04-10', [rec('2028-04-13', { skipped: true }), rec('2028-04-20', { skipped: true })], new Set())).toBe(false);
    });
});
