import { addDays, dayLabel, mondayOf, shortDayLabel, weekOf } from '../today/days';

export type CalendarZoom = 'day' | 'week' | 'month';
export const ZOOMS: readonly CalendarZoom[] = ['day', 'week', 'month'];
export const ZOOM_LABEL: Record<CalendarZoom, string> = { day: '日', week: '周', month: '月' };

const pad = (n: number) => String(n).padStart(2, '0');

export const zoomStep = (zoom: CalendarZoom, delta: -1 | 1): CalendarZoom => {
  const index = ZOOMS.indexOf(zoom) - delta;
  return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, index))]!;
};

const yearMonthOf = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return { year: year!, month: month!, date: date! };
};

export const monthKey = (day: string) => day.slice(0, 7);

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

export const shiftMonth = (day: string, offset: number) => {
  const { year, month, date } = yearMonthOf(day);
  const total = year * 12 + (month - 1) + offset;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  const clamped = Math.min(date, daysInMonth(nextYear, nextMonth));
  return `${String(nextYear).padStart(4, '0')}-${pad(nextMonth)}-${pad(clamped)}`;
};

export const shiftByZoom = (day: string, zoom: CalendarZoom, delta: -1 | 1) => {
  if (zoom === 'month') return shiftMonth(day, delta);
  return addDays(day, zoom === 'week' ? delta * 7 : delta);
};

export const monthGrid = (day: string) => {
  const first = `${monthKey(day)}-01`;
  const start = mondayOf(first);
  const full = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const hasSixthRow = full.slice(35).some((d) => monthKey(d) === monthKey(first));
  return hasSixthRow ? full : full.slice(0, 35);
};

export const rangeDays = (day: string, zoom: CalendarZoom) =>
  zoom === 'month' ? monthGrid(day) : weekOf(day);

export const weeksForDays = (days: readonly string[]) =>
  [...new Set(days.map(mondayOf))];

export const countedDays = (
  days: readonly string[], today: string, zoom: CalendarZoom, anchorDay: string,
) => days.filter((d) => d <= today && (zoom !== 'month' || monthKey(d) === monthKey(anchorDay)));

export const calendarTitle = (
  day: string, today: string, zoom: CalendarZoom, days: readonly string[],
) => {
  if (zoom === 'day') return `${day === today ? '今天 · ' : ''}${dayLabel(day)}`;
  if (zoom === 'week') return `${shortDayLabel(days[0]!)} – ${shortDayLabel(days[6]!)}`;
  const { year, month } = yearMonthOf(day);
  return `${year}年${month}月`;
};
