export const DIARY_SOFT_LIMIT = 5000;
export const NOTE_LIMIT = 1000;
export const DIARY_DEBOUNCE_MS = 600;

export type DiarySaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'too_long';

export type DiaryDayState = {
  text: string;
  version: number;
  dirty: boolean;
  composing: boolean;
  inFlight?: { text: string; seq: number };
  status: DiarySaveStatus;
  mergedNotice: boolean;
  tooLongOther?: string;
};

export const emptyDiaryDay = (): DiaryDayState => ({
  text: '', version: 0, dirty: false, composing: false, status: 'idle', mergedNotice: false,
});

export const extractOtherPart = (sent: string, merged: string): string => {
  if (!sent) return merged;
  if (merged === sent) return '';
  if (merged.endsWith(`\n\n${sent}`)) return merged.slice(0, merged.length - sent.length - 2);
  if (merged.startsWith(`${sent}\n\n`)) return merged.slice(sent.length + 2);
  return merged.replace(sent, '').trim();
};

export const reconcileMerge = (local: string, sent: string, merged: string): string => {
  if (local === sent) return merged;
  const other = extractOtherPart(sent, merged);
  if (!other || local.includes(other)) return local;
  return local ? `${local}\n\n${other}` : other;
};

export const diaryMaxLength = (storedText: string): number | undefined =>
  storedText.length > DIARY_SOFT_LIMIT ? undefined : DIARY_SOFT_LIMIT;

export const shortDayLabel = (day: string): string => {
  const [, month, date] = day.split('-').map(Number);
  return `${month}月${date}日`;
};

export const diaryStatusMessage = (entry?: DiaryDayState): string => {
  if (!entry) return '';
  if (entry.status === 'too_long') return '';
  if (entry.status === 'failed') return '没保存。';
  if (entry.inFlight || (entry.dirty && !entry.composing)) return '正在保存…';
  if (entry.status === 'saved') return '已保存';
  return '';
};

export const otherFailedDays = (entries: Readonly<Record<string, DiaryDayState>>, currentDay: string): string[] =>
  Object.entries(entries)
    .filter(([day, entry]) => day !== currentDay && (entry.status === 'failed' || entry.status === 'too_long'))
    .map(([day]) => day)
    .sort();

export const joinAppendedText = (
  current: string, added: string, limit: number,
): { ok: true; text: string } | { ok: false } => {
  const text = current ? `${current}\n${added}` : added;
  return text.length > limit ? { ok: false } : { ok: true, text };
};

export const hasWaitingDiary = (entry: DiaryDayState): boolean =>
  entry.dirty || entry.composing || Boolean(entry.inFlight) || entry.status === 'failed' || entry.status === 'too_long';
