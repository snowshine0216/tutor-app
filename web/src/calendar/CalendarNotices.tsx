import type { DiaryDayState } from '../diary/logic';
import type { DiarySnapshot } from '../diary/store';
import { shortDayLabel } from '../today/days';
import type { Entry } from '../today/saving';
import type { TodaySnapshot } from '../today/store';
import { unsavedItems, type ParentNotice, type UnsavedItem } from '../today/unsaved';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { taskKey } from '../today/writes';

type Handlers = {
  openParent: (notice: ParentNotice) => void;
  dismissParent: (key: string) => void;
  dismissGone: (key: string) => void;
  retryEntry: (entry: Entry) => void;
  viewEntry: (entry: Entry) => void;
  openDisabled: boolean;
  lockedIds?: ReadonlySet<string>;
};

type Props = {
  todayState: TodaySnapshot;
  diaryState: DiarySnapshot;
  handlers: Handlers;
  onRetryDiary: (day: string) => void;
  onViewDiary: (day: string) => void;
};

const currentDayTaskItems = (state: TodaySnapshot): UnsavedItem[] =>
  Object.values(state.entries)
    .filter((entry) => entry.day === state.day && (entry.status === 'failed' || entry.status === 'gone-note'))
    .map((entry): UnsavedItem => {
      const when = shortDayLabel(entry.day);
      const key = taskKey(entry.day, entry.base.id);
      if (entry.status === 'gone-note') {
        return { kind: 'gone-note', key, entry, text: `${when}「${entry.base.title}」：你写的备注还没有保存。` };
      }
      return { kind: 'failed', key, entry, text: `${when}的「${entry.base.title}」还没保存。` };
    });

const failedDiaryEntries = (state: DiarySnapshot): [string, DiaryDayState][] =>
  Object.entries(state.entries)
    .filter(([, entry]) => entry.status === 'failed' || entry.status === 'too_long')
    .sort(([a], [b]) => a.localeCompare(b));

export const CalendarNotices = ({
  todayState, diaryState, handlers, onRetryDiary, onViewDiary,
}: Props) => {
  const items = [...unsavedItems(todayState), ...currentDayTaskItems(todayState)];
  const diaries = failedDiaryEntries(diaryState);
  if (!items.length && !diaries.length) return null;
  return <div className="cal-notices">
    <UnsavedNotice items={items} handlers={handlers} />
    {diaries.map(([day, entry]) => (
      <div key={day} className="diary-error-banner" role="alert">
        <span>{entry.status === 'too_long' ? `${shortDayLabel(day)}的日记放不下，请删短一点再保存。` : `${shortDayLabel(day)}的日记还没保存。`}</span>
        <div className="today-unsaved-actions">
          {entry.status === 'failed' && <button type="button" className="today-button" onClick={() => onRetryDiary(day)}>再试一次</button>}
          <button type="button" className="today-button" onClick={() => onViewDiary(day)}>去看看</button>
        </div>
      </div>
    ))}
  </div>;
};
