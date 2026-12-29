// Pure UTC calendar-day arithmetic and repeat rules for tasks. Never computes "today".
export const TASK_SUBJECTS = ['chinese', 'math', 'english', 'other'] as const;
export const TASK_REPEATS = ['none', 'daily', 'weekdays', 'weekly'] as const;
export const TASK_DIFFICULTIES = ['easy', 'right', 'hard'] as const;

export type TaskSubject = (typeof TASK_SUBJECTS)[number];
export type TaskRepeat = (typeof TASK_REPEATS)[number];
export type TaskDifficulty = (typeof TASK_DIFFICULTIES)[number];

export type TaskRule = {
  repeat: TaskRepeat;
  weekdays: number;
  startDay: string;
  endDay: string | null;
};

export type TaskSeries = TaskRule & {
  id: string;
  title: string;
  subject: TaskSubject;
  detail: string;
  sort: number;
};

export type TaskDayRecord = {
  seriesId: string;
  day: string;
  done: boolean;
  minutes: number | null;
  difficulty: TaskDifficulty | null;
  note: string;
  skipped: boolean;
};

const MS_PER_DAY = 86_400_000;
export const MAX_TASK_DAY = '2099-12-31';
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ALL_WEEKDAYS_MASK = 0b1111111;

const pad2 = (n: number): string => String(n).padStart(2, '0');
const pad4 = (n: number): string => String(n).padStart(4, '0');

const parseParts = (day: string): readonly [number, number, number] | undefined => {
  const m = DAY_RE.exec(day);
  if (!m) return undefined;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

const makeUtcDate = (y: number, m: number, d: number): Date => {
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt;
};

export const isDay = (value: string): boolean => {
  const parts = parseParts(value);
  if (!parts) return false;
  const [y, m, d] = parts;
  const dt = makeUtcDate(y, m, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
};

const toUtcMs = (day: string): number => {
  const [y, m, d] = parseParts(day)!;
  return makeUtcDate(y, m, d).getTime();
};

const fromUtcMs = (ms: number): string => {
  const dt = new Date(ms);
  return `${pad4(dt.getUTCFullYear())}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
};

export const addDays = (day: string, offset: number): string => fromUtcMs(toUtcMs(day) + offset * MS_PER_DAY);
export const prevDay = (day: string): string => addDays(day, -1);

export const daySpan = (from: string, to: string): number =>
  Math.floor((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY) + 1;

export const dayRange = (from: string, to: string): string[] => {
  const span = daySpan(from, to);
  if (span <= 0) return [];
  const start = toUtcMs(from);
  return Array.from({ length: span }, (_, i) => fromUtcMs(start + i * MS_PER_DAY));
};

export const weekdayOf = (day: string): number => {
  const d = new Date(toUtcMs(day)).getUTCDay();
  return d === 0 ? 7 : d;
};

export const weekdaysToMask = (days: readonly number[]): number =>
  [...new Set(days)].reduce((mask, d) => mask | (1 << (d - 1)), 0);

export const maskToWeekdays = (mask: number): number[] =>
  [1, 2, 3, 4, 5, 6, 7].filter((d) => (mask & (1 << (d - 1))) !== 0);

export const isValidRule = (rule: TaskRule): boolean => {
  if (!isDay(rule.startDay)) return false;
  if (rule.endDay !== null && (!isDay(rule.endDay) || rule.endDay < rule.startDay)) return false;
  if (rule.repeat === 'none') return rule.endDay === null && rule.weekdays === 0;
  if (rule.repeat === 'weekly') return rule.weekdays > 0 && (rule.weekdays & ~ALL_WEEKDAYS_MASK) === 0;
  return rule.weekdays === 0;
};

export const hasRecord = (record: TaskDayRecord | undefined, hasPhoto = false): boolean =>
  hasPhoto || Boolean(record && (record.done || record.minutes !== null || record.difficulty !== null || record.note.trim() !== ''));

export const ruleMatches = (rule: TaskRule, day: string): boolean => {
  if (day < rule.startDay) return false;
  if (rule.endDay !== null && day > rule.endDay) return false;
  if (rule.repeat === 'none') return day === rule.startDay;
  if (rule.repeat === 'daily') return true;
  const wd = weekdayOf(day);
  if (rule.repeat === 'weekdays') return wd <= 5;
  return (rule.weekdays & (1 << (wd - 1))) !== 0;
};

export const isTaskOnDay = (rule: TaskRule, day: string, record: TaskDayRecord | undefined, hasPhoto = false): boolean =>
  !record?.skipped && (ruleMatches(rule, day) || hasRecord(record, hasPhoto));

export const daysInRange = (
  rule: TaskRule,
  records: readonly TaskDayRecord[],
  from: string,
  to: string,
): string[] => {
  const byDay = new Map(records.map((r) => [r.day, r]));
  return dayRange(from, to).filter((day) => isTaskOnDay(rule, day, byDay.get(day)));
};

const firstMatchFrom = (rule: TaskRule, from: string, end: string): string | undefined =>
  [0, 1, 2, 3, 4, 5, 6]
    .map((offset) => addDays(from, offset))
    .find((d) => d <= end && ruleMatches(rule, d));

const hasUnblockedMatch = (rule: TaskRule, start: string, end: string, skipped: ReadonlySet<string>): boolean => {
  const candidates = [start, ...[...skipped].filter((d) => d >= start && d < end).map((d) => addDays(d, 1))]
    .filter((d) => d <= end)
    .sort();
  return candidates.some((cand) => {
    const hit = firstMatchFrom(rule, cand, end);
    return hit !== undefined && !skipped.has(hit);
  });
};

export const hasVisibleDay = (
  rule: TaskRule,
  fromDay: string,
  records: readonly TaskDayRecord[],
  photoDays: ReadonlySet<string>,
): boolean => {
  if (rule.repeat === 'none') return !records.some((r) => r.day === rule.startDay && r.skipped);
  if (rule.endDay === null) return true;
  if (records.some((r) => r.day >= fromDay && !r.skipped && hasRecord(r))) return true;
  const skipped = new Set(records.filter((r) => r.skipped).map((r) => r.day));
  if ([...photoDays].some((d) => d >= fromDay && !skipped.has(d))) return true;
  const start = rule.startDay > fromDay ? rule.startDay : fromDay;
  return start <= rule.endDay && hasUnblockedMatch(rule, start, rule.endDay, skipped);
};
