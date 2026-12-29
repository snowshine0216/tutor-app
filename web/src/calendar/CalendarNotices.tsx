import type { ComponentProps } from 'react';
import type { DiarySnapshot } from '../diary/store';
import { shortDayLabel } from '../today/days';
import type { TodaySnapshot } from '../today/store';
import { unsavedItems, type UnsavedItem } from '../today/unsaved';
import { diaryUnsavedItems } from '../today/unsaved-diary';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { taskKey } from '../today/writes';

type Props = {
  todayState: TodaySnapshot;
  diaryState: DiarySnapshot;
  handlers: ComponentProps<typeof UnsavedNotice>['handlers'];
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

// In 周 and 月 no day is on screen, so the diary of the chosen day is listed as well.
const allDays = '';

export const CalendarNotices = ({ todayState, diaryState, handlers }: Props) => {
  const items = [
    ...unsavedItems(todayState), ...currentDayTaskItems(todayState), ...diaryUnsavedItems(diaryState.entries, allDays),
  ];
  return items.length ? <div className="cal-notices"><UnsavedNotice items={items} handlers={handlers} /></div> : null;
};
