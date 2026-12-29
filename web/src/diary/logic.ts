export const DIARY_SOFT_LIMIT = 5000;
export const MAX_DIARY_LENGTH = 20_000;
export const NOTE_LIMIT = 1000;
export const DIARY_DEBOUNCE_MS = 600;

type DiaryHold = 'typing' | 'composition' | 'composition-flush' | 'draft';
type DiarySaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'too_long';
export type PendingMerge = { sent: string; merged: string; version: number };

export type DiaryDayState = {
  text: string;
  serverText?: string;
  version: number;
  dirty: boolean;
  composing: boolean;
  hold?: DiaryHold;
  committed?: { value: string; ready?: boolean };
  pendingMerges?: readonly PendingMerge[];
  inFlight?: { text: string; seq: number };
  status: DiarySaveStatus;
  mergedNotice: boolean;
  tooLongOther?: string;
};

export const emptyDiaryDay = (): DiaryDayState => ({
  text: '', serverText: '', version: 0, dirty: false, composing: false, status: 'idle', mergedNotice: false,
});

export const isDiaryComposing = (entry?: DiaryDayState): boolean =>
  Boolean(entry && (entry.composing || entry.hold?.startsWith('composition')));

export const isDiaryDraft = (entry?: DiaryDayState): boolean =>
  Boolean(entry && entry.hold === 'draft' && entry.text !== (entry.serverText ?? ''));

export const diaryCanRetry = (entry?: DiaryDayState): boolean =>
  Boolean(entry && (entry.status === 'failed' || isDiaryDraft(entry)));

const diaryHasSaveable = (entry?: DiaryDayState): boolean => {
  if (!entry || entry.status === 'failed' || entry.status === 'too_long' || entry.hold === 'draft') return false;
  if (isDiaryComposing(entry)) {
    return Boolean(entry.committed?.ready && entry.committed.value !== (entry.serverText ?? ''));
  }
  return entry.dirty;
};

const safeBoundaryOther = (sent: string, merged: string): string | undefined => {
  if (!sent) return merged;
  if (merged === sent) return '';
  if (merged.endsWith(`\n\n${sent}`)) return merged.slice(0, merged.length - sent.length - 2);
  if (merged.startsWith(`${sent}\n\n`)) return merged.slice(sent.length + 2);
  return undefined;
};

export const reconcileMerge = (local: string, sent: string, merged: string): string => {
  if (local === sent) return merged;
  if (merged.includes(local)) return merged;
  if (local.includes(merged)) return local;
  const other = safeBoundaryOther(sent, merged);
  if (other !== undefined) {
    if (!other || local.includes(other)) return local;
    return local ? `${local}\n\n${other}` : other;
  }
  return local ? `${local}\n\n${merged}` : merged;
};

export const diaryMaxLength = (storedText: string): number | undefined =>
  storedText.length > DIARY_SOFT_LIMIT ? undefined : DIARY_SOFT_LIMIT;

export const shortDayLabel = (day: string): string => {
  const [, month, date] = day.split('-').map(Number);
  return `${month}月${date}日`;
};

export const diaryStatusMessage = (entry?: DiaryDayState): string => {
  if (!entry || entry.status === 'too_long') return '';
  if (entry.status === 'failed') return '没保存。';
  if (entry.inFlight || diaryHasSaveable(entry)) return '正在保存…';
  if (isDiaryDraft(entry)) return '没保存。';
  if (isDiaryComposing(entry)) return '';
  if (entry.status === 'saved') return '已保存';
  return '';
};

export const otherFailedDays = (entries: Readonly<Record<string, DiaryDayState>>, currentDay: string): string[] =>
  Object.entries(entries)
    .filter(([day, entry]) => day !== currentDay && (entry.status === 'failed' || entry.status === 'too_long' || isDiaryDraft(entry)))
    .map(([day]) => day)
    .sort();

export const joinAppendedText = (
  current: string, added: string, limit: number,
): { ok: true; text: string } | { ok: false } => {
  const text = current ? `${current}\n${added}` : added;
  return text.length > limit ? { ok: false } : { ok: true, text };
};

export const hasWaitingDiary = (entry: DiaryDayState): boolean =>
  entry.dirty || isDiaryComposing(entry) || Boolean(entry.inFlight)
  || Boolean(entry.pendingMerges?.length) || entry.status === 'failed' || entry.status === 'too_long';
