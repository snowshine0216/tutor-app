import type { Patch, Task } from './api';
import { mondayOf, shortDayLabel } from './days';
import { formFor, type FormDraft } from './form';
import { isPhotoBusy } from './photo-state';
import { isUnsaved, minutesValue, type Entry } from './saving';
import type { LastSubmittedForm } from './parent-idempotency';
import type { TodaySnapshot } from './store';
import type { DiaryDayState } from '../diary/logic';
import { diaryUnsavedItems, type DiaryUnsavedItem } from './unsaved-diary';
import { difficulties } from './view';
import { taskKey } from './writes';

export type ParentNotice = {
  key: string;
  day: string;
  title: string;
  deleting: boolean;
  missing: boolean;
  blocked: boolean;
  task?: Task;
  draft: FormDraft;
  clientId?: string;
  lastSubmitted?: LastSubmittedForm;
};

export type GoneRecord = {
  key: string;
  day: string;
  title: string;
  lost: readonly string[];
};

export type UnsavedItem =
  | { kind: 'parent'; key: string; notice: ParentNotice; text: string }
  | { kind: 'gone-record'; key: string; record: GoneRecord; text: string; detail: string }
  | { kind: 'gone-note'; key: string; entry: Entry; text: string }
  | { kind: 'failed'; key: string; entry: Entry; text: string }
  | { kind: 'photo'; key: string; day: string; id: string; title: string; canRetry: boolean; busy?: boolean; retrying?: boolean; text: string }
  | DiaryUnsavedItem;

const doneLabel = (done: boolean) => done ? '做完了' : '没做完';
const minutesLabel = (minutes: number | null) => minutes === null ? '清空了用时' : `${minutes} 分钟`;
const difficultyLabel = (difficulty: Task['difficulty']) => difficulty === null ? '清空了难度' : difficulties[difficulty];

export const lostLabels = (pending: Patch, rawMinutes?: string): string[] => {
  const parked = rawMinutes !== undefined && pending.minutes === undefined ? minutesValue(rawMinutes) : undefined;
  const minutes = pending.minutes !== undefined ? pending.minutes : parked;
  return [
    ...(pending.done !== undefined ? [doneLabel(pending.done)] : []),
    ...(minutes !== undefined ? [minutesLabel(minutes)] : []),
    ...(pending.difficulty !== undefined ? [difficultyLabel(pending.difficulty)] : []),
  ];
};

export const goneRecordFor = (
  previous: Entry | undefined, next: Entry, visible: boolean, shownDay: string,
): GoneRecord | undefined => {
  if (!previous || (next.status !== 'gone' && next.status !== 'gone-note')) return undefined;
  if (visible && shownDay === next.day) return undefined;
  const lost = lostLabels(previous.pending, previous.rawMinutes);
  if (!lost.length) return undefined;
  return { key: taskKey(next.day, next.base.id), day: next.day, title: next.base.title, lost };
};

export const upsertGoneRecord = (records: readonly GoneRecord[], record: GoneRecord | undefined): readonly GoneRecord[] => {
  if (!record) return records;
  const existing = records.find((item) => item.key === record.key);
  if (!existing) return [...records, record];
  const merged = [...existing.lost, ...record.lost.filter((label) => !existing.lost.includes(label))];
  return records.map((item) => item.key === record.key ? { ...item, lost: merged } : item);
};

const upsertParentNotice = (notices: readonly ParentNotice[], notice: ParentNotice): readonly ParentNotice[] => {
  const rest = notices.filter((item) => item.key !== notice.key);
  return [...rest, notice];
};

const removeByKey = <T extends { key: string }>(items: readonly T[], key: string): readonly T[] =>
  items.filter((item) => item.key !== key);

const parentNoticeText = (notice: ParentNotice): string => {
  if (notice.missing) return `「${notice.title}」没有保存好：这个任务这天已经没有了。`;
  return notice.deleting ? `「${notice.title}」没有删掉。` : `「${notice.title}」没有保存好。`;
};

const sortedDays = (days: readonly number[]) => [...days].sort((a, b) => a - b).join(',');

export const isFormDirty = (draft: FormDraft, day: string, task?: Task): boolean => {
  const base = formFor(day, task);
  return draft.title !== base.title || draft.detail !== base.detail || draft.subject !== base.subject
    || draft.startDay !== base.startDay || draft.repeat !== base.repeat || draft.endDay !== base.endDay
    || draft.scope !== base.scope || sortedDays(draft.weekdays) !== sortedDays(base.weekdays);
};

const goneItem = (record: GoneRecord): UnsavedItem => ({
  kind: 'gone-record',
  key: record.key,
  record,
  text: `「${record.title}」${shortDayLabel(record.day)}的记录没有保存：这个任务那天已经没有了。`,
  detail: record.lost.join(' · '),
});

const entryItem = (entry: Entry): UnsavedItem[] => {
  const key = taskKey(entry.day, entry.base.id);
  const when = shortDayLabel(entry.day);
  if (entry.status === 'gone-note') {
    return entry.pending.note ? [{ kind: 'gone-note', key, entry, text: `${when}「${entry.base.title}」：你写的备注还没有保存。` }] : [];
  }
  if (entry.status === 'too_long') {
    return [{ kind: 'failed', key, entry, text: `${when}「${entry.base.title}」的备注放不下，请删短一点再保存。` }];
  }
  if (isUnsaved(entry)) {
    return [{ kind: 'failed', key, entry, text: `${when}的「${entry.base.title}」还没保存。` }];
  }
  return [];
};

const isPhotoTaskGone = (state: TodaySnapshot, key: string, day: string, id: string, missing?: boolean): boolean => {
  const status = state.entries[key]?.status;
  if (missing || status === 'gone' || status === 'gone-note') return true;
  const week = state.weeks[mondayOf(day)];
  if (!week?.data) return false;
  return !week.data.days.find((row) => row.day === day)?.tasks.some((item) => item.id === id);
};

const isPhotoTaskShown = (state: TodaySnapshot, key: string, day: string, id: string): boolean => {
  if (state.dayShown === false || day !== state.day) return false;
  const status = state.entries[key]?.status;
  if (status === 'gone' || status === 'gone-note') return false;
  const week = state.weeks[mondayOf(day)];
  return Boolean(week?.data?.days.find((row) => row.day === day)?.tasks.some((item) => item.id === id));
};

const photoItem = (state: TodaySnapshot, key: string): UnsavedItem[] => {
  const held = state.heldPhotos?.[key];
  const photoState = state.photos?.[key];
  if (!held && !photoState?.lost) return [];
  const slash = key.indexOf('/');
  const day = key.slice(0, slash);
  const id = key.slice(slash + 1);
  const gone = isPhotoTaskGone(state, key, day, id, photoState?.missing);
  if (!gone && isPhotoTaskShown(state, key, day, id)) return [];
  const title = held?.title ?? photoState?.title ?? '';
  const busy = isPhotoBusy(photoState);
  return [{
    kind: 'photo', key, day, id, title, busy,
    retrying: Boolean(held && photoState?.busy === 'saving'),
    canRetry: Boolean(held && !gone),
    text: `「${title}」${shortDayLabel(day)}的照片还没保存。`,
  }];
};

const photoKeys = (state: TodaySnapshot) => [
  ...new Set([...Object.keys(state.heldPhotos ?? {}), ...Object.keys(state.photos ?? {})]),
];

export const unsavedItems = (state: TodaySnapshot, diaryEntries?: Readonly<Record<string, DiaryDayState>>): UnsavedItem[] => [
  ...(state.parentNotices ?? []).map((notice): UnsavedItem => ({
    kind: 'parent', key: notice.key, notice, text: parentNoticeText(notice),
  })),
  ...(state.goneRecords ?? []).map(goneItem),
  ...Object.values(state.entries)
    .filter((entry) => entry.day !== state.day || state.dayShown === false)
    .flatMap(entryItem),
  ...photoKeys(state).flatMap((key) => photoItem(state, key)),
  ...diaryUnsavedItems(diaryEntries, state.dayShown === false ? '' : state.day),
];

export const visibleUnsaved = (items: readonly UnsavedItem[], limit = 3) => ({
  shown: items.slice(0, limit),
  more: Math.max(0, items.length - limit),
});

type NoticeBox = { snapshot: () => TodaySnapshot; publish: (patch: Partial<TodaySnapshot>) => void };

export const createNoticeActions = ({ snapshot, publish }: NoticeBox) => ({
  addParentNotice: (notice: ParentNotice) =>
    publish({ parentNotices: upsertParentNotice(snapshot().parentNotices ?? [], notice) }),
  dismissParentNotice: (key: string) =>
    publish({ parentNotices: removeByKey(snapshot().parentNotices ?? [], key) }),
  dismissGoneRecord: (key: string) =>
    publish({ goneRecords: removeByKey(snapshot().goneRecords ?? [], key) }),
  dismissGoneNote: (key: string) => {
    const entries = snapshot().entries;
    const entry = entries[key];
    if (!entry || entry.status !== 'gone-note') return;
    publish({ entries: { ...entries, [key]: { ...entry, pending: {}, held: {}, committedNote: undefined, status: 'gone' } } });
  },
});
