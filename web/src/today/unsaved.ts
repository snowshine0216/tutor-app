import type { Patch, Task } from './api';
import { mondayOf, shortDayLabel } from './days';
import { formFor, type FormDraft } from './form';
import { hasUnsavableMinutes, isUnsaved, minutesValue, type Entry } from './saving';
import type { LastSubmittedForm } from './parent-idempotency';
import type { TodaySnapshot } from './store';
import type { DiaryDayState } from '../diary/logic';
import { diaryUnsavedItems, type DiaryUnsavedItem } from './unsaved-diary';
import { photoUnsavedItems, type EditingTask, type PhotoUnsavedItem } from './unsaved-photo';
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
  | { kind: 'parent'; key: string; notice: ParentNotice; text: string; saving?: boolean }
  | { kind: 'gone-record'; key: string; record: GoneRecord; text: string; detail: string }
  | { kind: 'gone-note'; key: string; entry: Entry; text: string }
  | { kind: 'failed'; key: string; entry: Entry; text: string; canRetry?: boolean; gone?: boolean }
  | PhotoUnsavedItem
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

const upsertParentNotice = (notices: readonly ParentNotice[], notice: ParentNotice): readonly ParentNotice[] =>
  [...notices.filter((item) => item.key !== notice.key), notice];
const removeByKey = <T extends { key: string }>(items: readonly T[], key: string): readonly T[] =>
  items.filter((item) => item.key !== key);

const parentNoticeText = (notice: ParentNotice, saving = false): string => {
  if (saving) return `「${notice.title}」正在保存…`;
  if (notice.missing) return `「${notice.title}」没有保存好：这个任务这天已经没有了。`;
  return notice.deleting ? `「${notice.title}」没有删掉。` : `「${notice.title}」没有保存好。`;
};

export const hasSavingNotice = (
  state: Pick<TodaySnapshot, 'parentNotices' | 'savingNoticeKeys'>, day: string, taskId: string,
): boolean => state.parentNotices?.some((n) => n.day === day && n.task?.id === taskId && state.savingNoticeKeys?.has(n.key)) === true;

const sortedDays = (days: readonly number[]) => [...days].sort((a, b) => a - b).join(',');

export const sameFormDraft = (a: FormDraft, b: FormDraft): boolean =>
  a.title === b.title && a.detail === b.detail && a.subject === b.subject
  && a.startDay === b.startDay && a.repeat === b.repeat && a.endDay === b.endDay
  && a.scope === b.scope && (a.sectionId ?? null) === (b.sectionId ?? null) && sortedDays(a.weekdays) === sortedDays(b.weekdays);

export const isFormDirty = (draft: FormDraft, day: string, task?: Task, defaultSectionId: string | null = null): boolean =>
  !sameFormDraft(draft, formFor(day, task, defaultSectionId));

const goneItem = (record: GoneRecord): UnsavedItem => ({
  kind: 'gone-record',
  key: record.key,
  record,
  text: `「${record.title}」${shortDayLabel(record.day)}的记录没有保存：这个任务那天已经没有了。`,
  detail: record.lost.join(' · '),
});

const isEntryTaskGone = (state: TodaySnapshot, entry: Entry): boolean => {
  if (entry.status === 'gone' || entry.status === 'gone-note') return true;
  const week = state.weeks[mondayOf(entry.day)];
  return week?.load === 'ready' && !week.data?.days.find((r) => r.day === entry.day)?.tasks.some((t) => t.id === entry.base.id);
};

const entryItem = (entry: Entry, cardHidden: boolean, gone: boolean): UnsavedItem[] => {
  const key = taskKey(entry.day, entry.base.id);
  const when = shortDayLabel(entry.day);
  if (cardHidden && entry.status === 'gone-note') {
    return entry.pending.note ? [{ kind: 'gone-note', key, entry, text: `${when}「${entry.base.title}」：你写的备注还没有保存。` }] : [];
  }
  if (cardHidden && entry.status === 'too_long') {
    return [{ kind: 'failed', key, entry, text: `${when}「${entry.base.title}」的备注放不下，请删短一点再保存。`, canRetry: false }];
  }
  if (cardHidden && isUnsaved(entry)) return [{ kind: 'failed', key, entry, text: `${when}的「${entry.base.title}」还没保存。` }];
  if ((cardHidden || gone) && hasUnsavableMinutes(entry)) {
    const text = gone ? `${when}「${entry.base.title}」的用时还没保存：这个任务这天已经没有了。` : `${when}「${entry.base.title}」的用时还没保存。`;
    return [{ kind: 'failed', key, entry, text, canRetry: false, ...(gone ? { gone: true } : {}) }];
  }
  return [];
};

const mergeParentNotices = (stored: readonly ParentNotice[] | undefined, open?: ParentNotice): ParentNotice[] => {
  const rest = (stored ?? []).filter((n) => n.key !== open?.key);
  return open ? [...rest, open] : rest;
};

export const unsavedItems = (
  state: TodaySnapshot, diaryEntries?: Readonly<Record<string, DiaryDayState>>,
  editing?: EditingTask, openParent?: ParentNotice, hiddenIds?: ReadonlySet<string>,
): UnsavedItem[] => [
  ...mergeParentNotices(state.parentNotices, openParent).map((notice): UnsavedItem => {
    const saving = state.savingNoticeKeys?.has(notice.key) === true;
    const shown = saving && state.savingNoticeTitles?.[notice.key] ? { ...notice, title: state.savingNoticeTitles[notice.key]! } : notice;
    return { kind: 'parent', key: notice.key, notice: shown, text: parentNoticeText(shown, saving), ...(saving ? { saving: true } : {}) };
  }),
  ...(state.goneRecords ?? []).map(goneItem),
  ...Object.values(state.entries).flatMap((entry) => {
    const gone = isEntryTaskGone(state, entry);
    const covered = (editing?.day === entry.day && editing.id === entry.base.id) || (entry.day === state.day && hiddenIds?.has(entry.base.id) === true);
    const cardHidden = entry.day !== state.day || state.dayShown === false || covered;
    return entryItem(entry, cardHidden, gone);
  }),
  ...photoUnsavedItems(state, editing, hiddenIds),
  ...diaryUnsavedItems(diaryEntries, state.dayShown === false ? '' : state.day),
];

export const visibleUnsaved = (items: readonly UnsavedItem[], limit = 3) => ({
  shown: items.slice(0, limit),
  more: Math.max(0, items.length - limit),
});

type NoticeBox = { snapshot: () => TodaySnapshot; publish: (patch: Partial<TodaySnapshot>) => void };

const withoutKey = (set: ReadonlySet<string> | undefined, key: string) =>
  new Set([...(set ?? [])].filter((k) => k !== key));
const withoutTitle = (titles: Readonly<Record<string, string>> | undefined, key: string) =>
  titles && key in titles ? Object.fromEntries(Object.entries(titles).filter(([k]) => k !== key)) : titles;

const lockNotice = ({ snapshot, publish }: NoticeBox, key: string, taskId?: string, title?: string) => {
  const state = snapshot();
  if (state.savingNoticeKeys?.has(key) || (taskId && state.lockedIds?.has(taskId))) return undefined;
  publish({
    savingNoticeKeys: new Set([...(state.savingNoticeKeys ?? []), key]),
    ...(title ? { savingNoticeTitles: { ...state.savingNoticeTitles, [key]: title } } : {}),
    ...(taskId ? { lockedIds: new Set([...(state.lockedIds ?? []), taskId]) } : {}),
  });
  return () => {
    const next = snapshot();
    publish({
      savingNoticeKeys: withoutKey(next.savingNoticeKeys, key),
      savingNoticeTitles: withoutTitle(next.savingNoticeTitles, key),
      ...(taskId ? { lockedIds: withoutKey(next.lockedIds, taskId) } : {}),
    });
  };
};

const clearEntryState = ({ snapshot, publish }: NoticeBox, key: string, match: (e: Entry) => boolean, next: (e: Entry) => Entry) => {
  const entries = snapshot().entries;
  const entry = entries[key];
  if (entry && match(entry)) publish({ entries: { ...entries, [key]: next(entry) } });
};

export const createNoticeActions = (box: NoticeBox) => ({
  addParentNotice: (notice: ParentNotice) => box.publish({ parentNotices: upsertParentNotice(box.snapshot().parentNotices ?? [], notice) }),
  dismissParentNotice: (key: string) => box.publish({ parentNotices: removeByKey(box.snapshot().parentNotices ?? [], key) }),
  lockParentNotice: (key: string, taskId?: string, title?: string) => lockNotice(box, key, taskId, title),
  dismissGoneRecord: (key: string) => box.publish({ goneRecords: removeByKey(box.snapshot().goneRecords ?? [], key) }),
  dismissGoneNote: (key: string) => clearEntryState(box, key, (e) => e.status === 'gone-note', (e) => ({ ...e, pending: {}, held: {}, committedNote: undefined, status: 'gone' })),
  dismissInvalidMinutes: (key: string) => clearEntryState(box, key, hasUnsavableMinutes, (e) => ({ ...e, rawMinutes: undefined, held: { ...e.held, minutes: undefined } })),
});
