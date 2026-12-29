import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { task } from '../today/fixtures.test-helper';
import { createTodayStore } from '../today/store';
import { unsavedItems } from '../today/unsaved';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { dayTasks } from '../today/view';
import { insertIntoDiary, insertIntoNote, isTaskMissing } from './insert';
import { createDictationStore } from './store';
import { IDLE_DICTATION, type DictationTarget } from './store-types';
import { attachDictationLifecycle } from './useDictation';
import { VoiceBanner } from './VoiceBanner';
import { VoiceBox } from './VoiceBox';

const DAY = '2026-12-28';
const OTHER = '2026-12-29';
const DIARY: DictationTarget = { kind: 'diary', day: DAY };
const NOTE: DictationTarget = { kind: 'note', day: DAY, taskId: task.id };
const noop = () => undefined;
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const boxActions = { start: noop, stop: noop, edit: noop, toggleVersion: noop, again: noop, drop: noop, applyInsert: noop };

const makeDom = () => {
  const docL = new Map<string, Set<() => void>>();
  const winL = new Map<string, Set<() => void>>();
  const on = (m: Map<string, Set<() => void>>) => (n: string, f: () => void) => { m.set(n, new Set([...(m.get(n) ?? []), f])); };
  const off = (m: Map<string, Set<() => void>>) => (n: string, f: () => void) => { m.get(n)?.delete(f); };
  const emit = (m: Map<string, Set<() => void>>, n: string) => m.get(n)?.forEach((f) => f());
  const doc = { visibilityState: 'visible', addEventListener: on(docL), removeEventListener: off(docL) };
  const win = { addEventListener: on(winL), removeEventListener: off(winL) };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  return { hide: () => { doc.visibilityState = 'hidden'; emit(docL, 'visibilitychange'); }, pagehide: () => emit(winL, 'pagehide') };
};

const checkLifecycle = async (dom: ReturnType<typeof makeDom>, how: 'hide' | 'pagehide' | 'leave') => {
  let active = 0;
  const store = createDictationStore({
    openMic: async () => { active += 1; return { stop: () => { active -= 1; } }; },
    post: async () => ({ heard: '好', text: '好', corrected: false }),
    stopSpeech: noop,
  });
  const detach = attachDictationLifecycle(store);
  store.start(DIARY); await flush();
  expect(active, how).toBe(1);
  if (how === 'hide') dom.hide();
  else if (how === 'pagehide') dom.pagehide();
  else detach();
  expect(active, how).toBe(0);
  if (how !== 'leave') detach();
};

const seedResult = async (target: DictationTarget, text: string) => {
  let feed!: (f: Int16Array) => void;
  const store = createDictationStore({
    openMic: async (cb) => { feed = cb; return { stop: noop }; },
    post: async () => ({ heard: text, text, corrected: false }),
    stopSpeech: noop,
  });
  store.start(target); await flush(); feed(new Int16Array(8000)); store.stop(); await flush();
  return store;
};

const checkWaitForRename = async () => {
  let renamed = false;
  const today = createTodayStore({
    get: async () => ({ days: [{ day: DAY, tasks: [renamed ? { ...task, id: 't2', note: '' } : { ...task, note: '旧' }] }] }),
    put: async (id, _d, patch) => ({ ...task, id, ...patch }),
  }, DAY);
  today.show(DAY); await flush();
  const release = today.lockTask(task.id)!;
  const recDict = await seedResult(NOTE, '语音内容');
  recDict.applyInsert((t, txt) => insertIntoNote(today, recDict, t.day, t.kind === 'note' ? t.taskId : '', txt));
  expect(recDict.snapshot()).toMatchObject({ phase: 'result', inserting: true });
  renamed = true; today.refresh();
  today.notifyRenamed({ oldId: task.id, newId: 't2', day: DAY, scope: 'day' });
  recDict.retargetTask(task.id, 't2', DAY, 'day'); release(); await flush();
  expect(recDict.snapshot().phase).toBe('idle');
  expect(dayTasks(today.snapshot(), DAY).find((t) => t.id === 't2')?.note).toBe('语音内容');
};

const checkDiaryUnsavedNotice = () => {
  const today = createTodayStore(undefined, OTHER);
  const items = unsavedItems(today.snapshot(), { [DAY]: { text: '未保存', version: 0, dirty: true, composing: false, status: 'failed', mergedNotice: false } });
  expect(items).toMatchObject([{ kind: 'diary', day: DAY, canRetry: true }]);
  const html = renderToStaticMarkup(<UnsavedNotice items={items} handlers={{
    openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
    retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled: false,
  }} />);
  expect(html).toContain('12月28日的日记还没保存。'); expect(html).toContain('再试一次');
};

const checkVoiceAndDiaryMarkup = () => {
  const opening = renderToStaticMarkup(<VoiceBox target={DIARY} state={{ ...IDLE_DICTATION, phase: 'opening', target: DIARY }} actions={boxActions} insert={() => 'ok'} />);
  expect(opening).toContain('正在打开麦克风…'); expect(opening).not.toContain('正在听');
  const sw = renderToStaticMarkup(<VoiceBox target={NOTE} state={{ ...IDLE_DICTATION, phase: 'result', target: DIARY, text: '旧话', pendingSwitch: NOTE }} actions={boxActions} insert={() => 'ok'} />);
  for (const txt of ['上一段话还没放好，先放好还是不要了？', '去放好', '不要了']) expect(sw).toContain(txt);
  const cooled = renderToStaticMarkup(<VoiceBox target={DIARY} state={IDLE_DICTATION} actions={boxActions} insert={() => 'ok'} recentlyInserted />);
  expect(cooled).toContain('已放进日记'); expect(cooled).not.toContain('🎤 说日记');
  const missing = renderToStaticMarkup(<VoiceBanner state={{ ...IDLE_DICTATION, phase: 'result', target: NOTE, text: '丢的任务的话', missingTask: true }} visible={false} onStop={noop} onDrop={noop} onGoTo={noop} />);
  for (const txt of ['这个任务不在了。', '丢的任务的话', '复制', '不要了']) expect(missing).toContain(txt);
  const listening = renderToStaticMarkup(<VoiceBanner state={{ ...IDLE_DICTATION, phase: 'listening', target: NOTE, elapsedSec: 5 }} visible={false} onStop={noop} onDrop={noop} onGoTo={noop} />);
  expect(listening).toContain('正在听……慢慢说'); expect(listening).toContain('说完了');
  checkDiaryUnsavedNotice();
};

const checkWaitLoadFailed = async () => {
  let failLoad = false;
  const today = createTodayStore({
    get: async () => { if (failLoad) throw new Error('offline'); return { days: [{ day: DAY, tasks: [{ ...task, note: '' }] }] }; },
    put: async (id, _d, patch) => ({ ...task, id, ...patch }),
  }, DAY);
  today.show(DAY); await flush();
  const release = today.lockTask(task.id)!;
  const recDict = await seedResult(NOTE, '保留这段话');
  recDict.applyInsert((t, txt) => insertIntoNote(today, recDict, t.day, t.kind === 'note' ? t.taskId : '', txt));
  expect(recDict.snapshot()).toMatchObject({ phase: 'result', inserting: true });
  failLoad = true; today.refresh(); release(); await flush();
  expect(recDict.snapshot()).toMatchObject({ phase: 'result', inserting: false, text: '保留这段话', notice: '没能放进去，请再试一次。' });
};

const checkWaitTimeout = async () => {
  vi.useFakeTimers();
  try {
    const today = createTodayStore({
      get: async () => ({ days: [{ day: DAY, tasks: [{ ...task, note: '' }] }] }),
      put: async (id, _d, patch) => ({ ...task, id, ...patch }),
    }, DAY);
    today.show(DAY); await flush();
    const release = today.lockTask(task.id)!;
    const recDict = await seedResult(NOTE, '超时保留');
    recDict.applyInsert((t, txt) => insertIntoNote(today, recDict, t.day, t.kind === 'note' ? t.taskId : '', txt));
    expect(recDict.snapshot()).toMatchObject({ phase: 'result', inserting: true });
    await vi.advanceTimersByTimeAsync(20_000); await flush();
    expect(recDict.snapshot()).toMatchObject({ phase: 'result', inserting: false, text: '超时保留', notice: '没能放进去，请再试一次。' });
    release();
  } finally { vi.useRealTimers(); }
};

describe('F164 voice integration, lifecycle and UI notices', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('turns mic off on hiding, pagehide and leaving', { meta: { guards: ['R392.19'] } }, async () => {
    const dom = makeDom();
    for (const how of ['hide', 'pagehide', 'leave'] as const) await checkLifecycle(dom, how);
  });

  it('does not insert into a missing task or a full note/diary', { meta: { guards: ['R392.20'] } }, async () => {
    const today = createTodayStore({
      get: async () => ({ days: [{ day: DAY, tasks: [{ ...task, note: '字'.repeat(999) }] }] }),
      put: async (_id, _d, patch) => ({ ...task, ...patch }),
    }, DAY);
    today.show(DAY); await flush();
    const dict = createDictationStore({ openMic: async () => ({ stop: noop }), post: async () => ({ heard: '新', text: '新', corrected: false }), stopSpeech: noop });
    expect(insertIntoNote(today, dict, DAY, 'missing-id', '你好')).toBe('missing');
    expect(insertIntoNote(today, dict, DAY, task.id, '一二')).toBe('too_long');
    expect(isTaskMissing(today, DAY, 'missing-id')).toBe(true);
    expect(isTaskMissing(today, DAY, task.id)).toBe(false);
    const diary = createDiaryStore({ get: async () => ({ days: [] }), put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, DAY);
    diary.show(DAY); await flush(); diary.type(DAY, '甲'.repeat(4999), false);
    expect(insertIntoDiary(diary, DAY, '一二')).toBe('too_long');
  });

  it('waits during parent edit before inserting into note and follows the renamed task', { meta: { guards: ['R392.15'] } }, () => checkWaitForRename());

  it('stops waiting to insert into a note on failed load or after 20 seconds and keeps the text', { meta: { guards: ['R392.24'] } }, async () => {
    await checkWaitLoadFailed();
    await checkWaitTimeout();
  });

  it('renders opening message, switch prompt, missing task copy/drop, cooldown, banner and diary unsaved notice', { meta: { guards: ['R392.12'] } }, () => checkVoiceAndDiaryMarkup());
});
