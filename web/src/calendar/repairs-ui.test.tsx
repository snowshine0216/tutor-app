import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { day as baseDay, task } from '../today/fixtures.test-helper';
import { isDayShown } from '../today/store-state';
import { createDictationStore } from '../dictation/store';
import { VoiceBanner } from '../dictation/VoiceBanner';
import { TaskSection } from '../today/TaskSection';
import { CalendarCard } from './CalendarCard';
import { shouldFocusHeading, type DayInfo } from './totals';

const noop = () => undefined;
const emptyInfo = (day: string): DayInfo => ({ day, tasks: [], hasDiary: false, diaryText: '' });

const checkZoomAria = (zoom: 'day' | 'week' | 'month') => {
  const loading = renderToStaticMarkup(
    <CalendarCard day={baseDay} today={baseDay} zoom={zoom} info={emptyInfo}
      loadStatus="loading" weekStatus={() => 'loading'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
  );
  expect(loading, `loading ${zoom}`).toContain('正在加载');
  expect(loading, `loading ${zoom}`).not.toContain('0/0');
  const failed = renderToStaticMarkup(
    <CalendarCard day={baseDay} today={baseDay} zoom={zoom} info={emptyInfo}
      loadStatus="failed" weekStatus={() => 'failed'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
  );
  expect(failed, `failed ${zoom}`).toContain('没有加载出来');
  expect(failed, `failed ${zoom}`).not.toContain('0/0');
};

const checkVoiceStopAndBanner = async () => {
  let micActive = 0;
  const store = createDictationStore({
    openMic: async () => { micActive += 1; return { stop: () => { micActive -= 1; } }; },
    post: async () => ({ text: '你好', heard: '你好', corrected: false }), stopSpeech: noop,
  });
  store.start({ kind: 'diary', day: baseDay }); await Promise.resolve();
  expect(store.snapshot().phase).toBe('listening'); store.leave(); expect(micActive).toBe(0);
  const waiting = renderToStaticMarkup(<VoiceBanner state={{ ...store.snapshot(), phase: 'waiting', target: { kind: 'diary', day: baseDay } }} visible={false} onStop={noop} onDrop={noop} onGoTo={noop} />);
  expect(waiting).toContain('role="status"'); expect(waiting).toContain('正在写成文字，再检查听错的字');
  const result = renderToStaticMarkup(<VoiceBanner state={{ ...store.snapshot(), phase: 'result', target: { kind: 'diary', day: baseDay }, text: '你好', heard: '你好', fixed: '你好', corrected: false, version: 'heard', edits: { fixed: '你好', heard: '你好' } }} visible={false} onStop={noop} onDrop={noop} onGoTo={noop} />);
  expect(result).toContain('去放好');
};

describe('T165 calendar aria labels, loading counts and focus helper', () => {
  it('treats the day cards as hidden in week and month while page stays visible', { meta: { guards: ['R396.10'] } }, () => {
    expect(isDayShown({ visible: true, dayShown: true, day: baseDay })).toBe(true);
    expect(isDayShown({ visible: true, dayShown: false, day: baseDay })).toBe(false);
    expect(isDayShown({ visible: false, dayShown: true, day: baseDay })).toBe(false);
    expect(isDayShown({ visible: true, dayShown: true, day: baseDay }, '2026-12-29')).toBe(false);
  });

  it('never says 0/0 in day, week or month when a week is loading or failed', { meta: { guards: ['R396.17'] } }, () => {
    (['day', 'week', 'month'] as const).forEach(checkZoomAria);
    const staleSection = renderToStaticMarkup(<TaskSection isToday load="loading" tasks={[task]} retry={noop} />);
    expect(staleSection).toContain('正在加载…');
    expect(staleSection).not.toContain('today-count');
  });

  it('moves focus to the day heading when opening a day from week/month or disabling -/+', { meta: { guards: ['R396.19'] } }, () => {
    expect(shouldFocusHeading('month', 'day', 'select')).toBe(true);
    expect(shouldFocusHeading('week', 'day', 'select')).toBe(true);
    expect(shouldFocusHeading('day', 'day', 'select')).toBe(false);
    expect(shouldFocusHeading('month', 'week', 'zoom')).toBe(false);
    expect(shouldFocusHeading('week', 'day', 'zoom')).toBe(true);
    expect(shouldFocusHeading('week', 'month', 'zoom')).toBe(true);
    expect(shouldFocusHeading('day', 'week', 'zoom')).toBe(false);
    const html = renderToStaticMarkup(
      <CalendarCard day={baseDay} today={baseDay} zoom="day" info={emptyInfo}
        loadStatus="ready" weekStatus={() => 'ready'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />,
    );
    expect(html).toContain('tabindex="-1"');
  });

  it('stops an active recording when leaving day view and keeps the banner visible in week/month', { meta: { guards: ['R396.13'] } }, checkVoiceStopAndBanner);
});
