import { expect, it } from 'vitest';
import { addDays, dayLabel, localDay, weekOf } from './days';

const yearEnd = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];

it('uses the same Monday-first week for a Monday, Sunday and December 31', () => {
  expect(weekOf('2026-12-28')).toEqual(yearEnd);
  expect(weekOf('2027-01-03')).toEqual(yearEnd);
  expect(weekOf('2026-12-31')).toEqual(yearEnd);
  expect(dayLabel('2026-12-28')).toBe('12月28日 星期一');
  expect(dayLabel('2027-01-03')).toBe('1月3日 星期日');
});

it('crosses February 29 in either direction and keeps a seven-day week', () => {
  expect(weekOf('2028-02-29')).toEqual([
    '2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05',
  ]);
  expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
});

it('takes the device date at 00:30 and 23:30', () => {
  expect(localDay(new Date(2026, 11, 28, 0, 30))).toBe('2026-12-28');
  expect(localDay(new Date(2026, 11, 28, 23, 30))).toBe('2026-12-28');
});
