import { useRef, type ReactNode } from 'react';
import { mondayOf } from '../today/days';
import {
  diaryCanRetry, diaryMaxLength, diaryStatusMessage, otherFailedDays, shortDayLabel, type DiaryDayState,
} from './logic';
import type { DiarySnapshot } from './store';
import type { useDiary } from './useDiary';
import './diary.css';

type Props = {
  day: string;
  today: string;
  diary: ReturnType<typeof useDiary>;
  voice?: ReactNode;
};

const OtherDayErrors = ({ state, day, retry }: { state: DiarySnapshot; day: string; retry: (d: string) => void }) => {
  const days = otherFailedDays(state.entries, day);
  return <>
    {days.map((d) => (
      <div key={d} className="diary-error-banner" role="alert">
        <span>{shortDayLabel(d)}的日记还没保存。</span>
        {state.entries[d]?.status !== 'too_long' && (
          <button type="button" className="today-button" onClick={() => retry(d)}>再试一次</button>
        )}
      </div>
    ))}
  </>;
};

const DiaryStatus = ({ day, entry, retry }: { day: string; entry?: DiaryDayState; retry: (d: string) => void }) => {
  const text = diaryStatusMessage(entry);
  const canRetry = diaryCanRetry(entry);
  return <div className="diary-status-wrap">
    <span className={`today-save-status${canRetry ? ' today-save-failed' : ''}`} role="status">{text}</span>
    {canRetry && <button type="button" className="today-button" onClick={() => retry(day)}>再试一次</button>}
  </div>;
};

const TooLongPanel = ({ entry }: { entry?: DiaryDayState }) => {
  if (entry?.status !== 'too_long' || entry.tooLongOther === undefined) return null;
  return <div>
    <p className="diary-error-banner" role="alert">两台设备都写了很多，放不下。请删短一点再保存。</p>
    <div className="diary-other-box" aria-label="另一台设备的日记">{entry.tooLongOther}</div>
  </div>;
};

const DiaryTextarea = ({
  day, text, disabled, store,
}: { day: string; text: string; disabled: boolean; store: ReturnType<typeof useDiary>['store'] }) => {
  const composing = useRef(false);
  return <textarea
    className="diary-input" aria-label="日记"
    placeholder="今天发生了什么？可以打字，也可以用说的。"
    maxLength={diaryMaxLength(text)} disabled={disabled} value={text}
    onCompositionStart={() => { composing.current = true; store.compose(day); }}
    onCompositionEnd={(e) => { composing.current = false; store.type(day, e.currentTarget.value, false); }}
    onChange={(e) => store.type(day, e.currentTarget.value, composing.current)}
    onBlur={() => store.flush(day)}
  />;
};

const LoadFailedBanner = ({ day, retry }: { day: string; retry: (d: string) => void }) => (
  <div className="diary-error-banner" role="alert">
    <span>日记没有加载出来。</span>
    <button type="button" className="today-button" onClick={() => retry(day)}>再试一次</button>
  </div>
);

export const DiarySection = ({ day, today, diary, voice }: Props) => {
  const { state, store } = diary;
  const entry = state.entries[day];
  const weekLoad = state.weeks[mondayOf(day)]?.load ?? 'loading';
  const loadFailed = weekLoad === 'failed' && !entry;
  const disabled = loadFailed || (weekLoad === 'loading' && !entry);
  return <section className="today-panel" aria-label="日记">
    <div className="today-heading">
      <h2>{day === today ? '今天的日记' : '这天的日记'}</h2>
      <DiaryStatus day={day} entry={entry} retry={store.retry} />
    </div>
    <OtherDayErrors state={state} day={day} retry={store.retry} />
    {loadFailed && <LoadFailedBanner day={day} retry={store.retryLoad} />}
    {entry?.mergedNotice && <p className="diary-notice" role="status">另一台设备也写了这天的日记，两段都放在这里了。</p>}
    <DiaryTextarea key={day} day={day} text={entry?.text ?? ''} disabled={disabled} store={store} />
    <TooLongPanel entry={entry} />
    {voice && <div className="diary-actions">{voice}</div>}
  </section>;
};
