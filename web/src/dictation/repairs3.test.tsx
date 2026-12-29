import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { createTodayStore } from '../today/store';
import { task } from '../today/fixtures.test-helper';
import { createDictationStore, type DictationTarget } from './store';
import { ActiveVoiceBanner, DiaryVoice, DictationProvider } from './useDictation';

const keptStore = vi.hoisted(() => ({ current: null as ReturnType<typeof createDictationStore> | null }));
vi.mock('../tutor', () => ({ useTutor: () => ({ stopSpeech: () => undefined }) }));
vi.mock('../keep', () => ({ useKept: <T,>(key: string, init: T) => [key === 'today-dictation' && keptStore.current ? keptStore.current : init, () => undefined] }));

const DAY = '2026-12-28';
const DAY2 = '2026-12-29';
const DIARY1: DictationTarget = { kind: 'diary', day: DAY };
const DIARY2: DictationTarget = { kind: 'diary', day: DAY2 };
const NOTE: DictationTarget = { kind: 'note', day: DAY, taskId: task.id };
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

const makeProviderProps = async (day: string, failGet: boolean) => {
  const todayStore = createTodayStore({ get: async () => ({ days: [{ day, tasks: [task] }] }), put: async (_i, _d, p) => ({ ...task, ...p }) }, day);
  const diaryStore = createDiaryStore({
    get: async () => { if (failGet) throw new Error('offline'); return { days: [] }; },
    put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }),
  }, day);
  diaryStore.show(day);
  await flush();
  return { today: { store: todayStore, state: todayStore.snapshot() }, diary: { store: diaryStore, state: diaryStore.snapshot() } };
};

const seedBannerDictation = async () => {
  let feed!: (f: Int16Array) => void;
  const dict = createDictationStore({
    openMic: async (cb) => { feed = cb; return { stop: () => undefined }; },
    post: async () => ({ heard: '旧话', text: '旧话', corrected: false }),
    stopSpeech: () => undefined,
  });
  dict.start(DIARY1); await flush(); feed(new Int16Array(8000)); dict.stop(); await flush();
  return dict;
};

const renderBanner = (p: Awaited<ReturnType<typeof makeProviderProps>>) => renderToStaticMarkup(
  <DictationProvider day={DAY2} today={p.today} diary={p.diary} onGoTo={() => undefined}>
    <ActiveVoiceBanner day={DAY2} dayShown expanded={{}} />
  </DictationProvider>,
);

describe('T164 review2 provider, banner and diary-disabled guards', () => {
  beforeEach(() => { keptStore.current = null; });

  it('disables 说日记 when diary failed to load and enables it when ready (B8)', { meta: { guards: ['R392.37'] } }, async () => {
    const failed = await makeProviderProps(DAY, true);
    const failedHtml = renderToStaticMarkup(
      <DictationProvider day={DAY} today={failed.today} diary={failed.diary} onGoTo={() => undefined}>
        <DiaryVoice day={DAY} />
      </DictationProvider>,
    );
    expect(failedHtml).toContain('disabled=""');
    expect(failedHtml).toContain('说日记');

    const ready = await makeProviderProps(DAY, false);
    const readyHtml = renderToStaticMarkup(
      <DictationProvider day={DAY} today={ready.today} diary={ready.diary} onGoTo={() => undefined}>
        <DiaryVoice day={DAY} />
      </DictationProvider>,
    );
    expect(readyHtml).not.toContain('disabled=""');
  });

  it('hides ActiveVoiceBanner when SwitchPrompt is visible and shows it otherwise (item 12)', { meta: { guards: ['R392.40'] } }, async () => {
    const dict = await seedBannerDictation();
    keptStore.current = dict;
    const p = await makeProviderProps(DAY2, false);
    const withoutPrompt = renderBanner(p);
    expect(withoutPrompt).toContain('去放好');
    expect(withoutPrompt).toContain('不要了');
    dict.start(DIARY2);
    expect(renderBanner(p)).toBe('');
  });

  it('stops mic immediately on leaveIfTarget and ignores other targets (B7 / day change)', { meta: { guards: ['R392.35', 'R392.43'] } }, async () => {
    let stops = 0;
    let feed!: (f: Int16Array) => void;
    const post = vi.fn(async () => ({ heard: '说完', text: '说完', corrected: false }));
    const store = createDictationStore({
      openMic: async (cb) => { feed = cb; return { stop: () => { stops += 1; } }; },
      post, stopSpeech: () => undefined,
    });
    store.start(NOTE); await flush(); feed(new Int16Array(8000));
    store.leaveIfTarget(DIARY1);
    expect(stops).toBe(0);
    expect(store.snapshot().phase).toBe('listening');
    store.leaveIfTarget(NOTE);
    expect(stops).toBe(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(store.snapshot().phase).toBe('waiting');
  });

  it('keeps the target day from the clicked slot and never hardcodes a fixed date', { meta: { guards: ['R392.44'] } }, async () => {
    const store = createDictationStore({
      openMic: async (cb) => { cb(new Int16Array(8000)); return { stop: () => undefined }; },
      post: async () => ({ heard: 'ok', text: 'ok', corrected: false }),
      stopSpeech: () => undefined,
    });
    const customDay = '2029-05-11';
    store.start({ kind: 'diary', day: customDay }); await flush(); store.stop(); await flush();
    expect(store.snapshot().target).toEqual({ kind: 'diary', day: customDay });
  });
});
