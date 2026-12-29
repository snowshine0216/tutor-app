import type { DiaryDayState } from '../diary/logic';
import { isDiaryDraft } from '../diary/logic';
import { shortDayLabel } from './days';

export type DiaryUnsavedItem = {
  kind: 'diary';
  key: string;
  day: string;
  canRetry: boolean;
  text: string;
};

export const diaryUnsavedItems = (
  entries: Readonly<Record<string, DiaryDayState>> | undefined,
  currentDay: string,
): DiaryUnsavedItem[] => {
  if (!entries) return [];
  return Object.entries(entries)
    .filter(([d, e]) => d !== currentDay && (e.status === 'failed' || e.status === 'too_long' || isDiaryDraft(e)))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, e]) => ({
      kind: 'diary' as const,
      key: d,
      day: d,
      canRetry: e.status !== 'too_long',
      text: e.status === 'too_long'
        ? (e.tooLongOther === undefined
          ? `${shortDayLabel(d)}的日记太长了，请删短一点再保存。`
          : `${shortDayLabel(d)}的日记放不下，请删短一点再保存。`)
        : `${shortDayLabel(d)}的日记还没保存。`,
    }));
};
