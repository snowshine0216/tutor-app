import type { readDbTruth } from './calendar-parity-helpers';

// Independent UTC date arithmetic (never imports web calendar date helpers).
const toMs = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
};
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const isoAdd = (iso: string, delta: number) => fromMs(toMs(iso) + delta * 86_400_000);
const isoWeekday = (iso: string) => (new Date(toMs(iso)).getUTCDay() + 6) % 7;
export const isoMonday = (iso: string) => isoAdd(iso, -isoWeekday(iso));

export const isoShiftMonth = (iso: string, offset: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  const idx = y! * 12 + (m! - 1) + offset;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  const maxD = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(Math.min(d!, maxD)).padStart(2, '0')}`;
};

export const isoRange = (anchor: string, zoom: 'day' | 'week' | 'month') => {
  if (zoom !== 'month') return Array.from({ length: 7 }, (_, i) => isoAdd(isoMonday(anchor), i));
  const first = `${anchor.slice(0, 7)}-01`;
  const start = isoMonday(first);
  const days = Array.from({ length: 42 }, (_, i) => isoAdd(start, i));
  return days.slice(35).some((d) => d.slice(0, 7) === anchor.slice(0, 7)) ? days : days.slice(0, 35);
};

export const isoWeeks = (days: readonly string[]) => [...new Set(days.map(isoMonday))];

export const indepTotals = (
  truth: ReturnType<typeof readDbTruth>, days: readonly string[], today: string,
  zoom: 'day' | 'week' | 'month', anchor: string,
) => {
  const counted = days.filter((d) => d <= today && (zoom !== 'month' || d.slice(0, 7) === anchor.slice(0, 7)));
  if (!counted.length) return { done: 0, total: 0, minutes: 0, diaryDays: 0, future: true };
  return counted.reduce((acc, d) => {
    const t = truth(d);
    return {
      done: acc.done + t.done, total: acc.total + t.total,
      minutes: acc.minutes + t.minutes, diaryDays: acc.diaryDays + Number(t.hasDiary), future: false,
    };
  }, { done: 0, total: 0, minutes: 0, diaryDays: 0, future: false });
};
