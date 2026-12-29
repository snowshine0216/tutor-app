const pad = (n: number) => String(n).padStart(2, '0');
const format = (year: number, month: number, day: number) =>
  `${String(year).padStart(4, '0')}-${pad(month + 1)}-${pad(day)}`;

export const localDay = (date: Date) => format(date.getFullYear(), date.getMonth(), date.getDate());

const utcDate = (day: string) => new Date(day + 'T00:00:00Z');
export const weekdayNames = ['一', '二', '三', '四', '五', '六', '日'] as const;
export const weekdayIndex = (day: string) => (utcDate(day).getUTCDay() + 6) % 7;
export const monthDay = (day: string) => utcDate(day).getUTCDate();

export const addDays = (day: string, offset: number) => {
  const date = new Date(utcDate(day).getTime() + offset * 86_400_000);
  return format(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

export const mondayOf = (day: string) => addDays(day, -weekdayIndex(day));
export const weekOf = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(day), i));

export const shortDayLabel = (day: string) =>
  `${utcDate(day).getUTCMonth() + 1}月${monthDay(day)}日`;

export const dayLabel = (day: string) =>
  `${shortDayLabel(day)} 星期${weekdayNames[weekdayIndex(day)]}`;
