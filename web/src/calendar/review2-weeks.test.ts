import { describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import type { DiaryRange } from '../diary/api';
import type { Task, Week } from '../today/api';
import { deferred, task } from '../today/fixtures.test-helper';
import { createTodayStore } from '../today/store';
import { activeTasks, todayLine } from '../today/view';
import { mondayOf } from '../today/days';
import { monthGrid, weeksForDays } from './dates';
import { openWorksheetInCheck, isCheckBusy } from '../check/photo-state';
import type { Photo } from '../photo';

const MAY31 = '2024-05-31';
const MAY30 = '2024-05-30';
const MAY27 = '2024-05-27';
const JUN30 = '2024-06-30';
const MAY8 = '2024-05-08';
const MAY7 = '2024-05-07';
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const weekOf = (d: string, tasks: Task[] = []): Week => ({ days: [{ day: d, tasks }] });
const diaryOf = (days: DiaryRange['days'] = []): DiaryRange => ({ days });

describe('T165 review2 week refresh, diary reload, greeting and slow check', () => {
  it('reloads a diary week even when one entry is waiting and keeps that entry', { meta: { guards: ['R396.30'] } }, async () => {
    let remote = '';
    const get = vi.fn(async () => diaryOf(remote ? [{ day: MAY30, text: remote, version: 1 }] : []));
    const diary = createDiaryStore({
      get,
      put: async () => { throw new Error('offline'); },
    }, MAY31);
    diary.show(MAY31); await flush();
    diary.type(MAY31, '草稿', false); diary.flush(MAY31); await flush();
    remote = '第二台';
    get.mockClear();
    diary.leave(); diary.show(MAY31); await flush();
    expect(get).toHaveBeenCalledWith(MAY27, '2024-06-02');
    expect(diary.snapshot().entries[MAY30]?.text).toBe('第二台');
    expect(diary.snapshot().entries[MAY31]?.text).toBe('草稿');
  });

  const setupRevisit = () => {
    let taskCount = 1;
    const taskGet = vi.fn(async (from: string) => from === '2024-05-06'
      ? weekOf(MAY8, Array.from({ length: taskCount }, (_, i) => ({ ...task, id: `t${i}` }))) : weekOf(from));
    const diaryGet = vi.fn(async (from: string) => from === '2024-05-06' && taskCount > 1
      ? diaryOf([{ day: MAY7, text: '远端日记', version: 1 }]) : diaryOf());
    const store = createTodayStore({ get: taskGet, put: async () => task }, MAY31);
    const diary = createDiaryStore({ get: diaryGet, put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, MAY31);
    return { setCount: (n: number) => { taskCount = n; }, taskGet, diaryGet, store, diary };
  };

  it('reloads weeks entering the screen and marks them loading while staying weeks stay put', { meta: { guards: ['R396.31'] } }, async () => {
    const { setCount, taskGet, diaryGet, store, diary } = setupRevisit();
    const mayWeeks = weeksForDays(monthGrid(MAY31)), junWeeks = weeksForDays(monthGrid(JUN30));
    store.show(MAY31); diary.show(MAY31); store.watchWeeks(mayWeeks); diary.watchWeeks(mayWeeks); await flush();
    setCount(2); taskGet.mockClear(); diaryGet.mockClear();
    store.select(JUN30); diary.select(JUN30); store.watchWeeks(junWeeks); diary.watchWeeks(junWeeks); await flush();
    expect(taskGet.mock.calls.map(([f]) => f).sort()).toEqual(['2024-06-03', '2024-06-10', '2024-06-17', '2024-06-24']);
    expect(diaryGet.mock.calls.map(([f]) => f).sort()).toEqual(['2024-06-03', '2024-06-10', '2024-06-17', '2024-06-24']);
    const pendingTask = deferred<Week>(); taskGet.mockImplementationOnce(() => pendingTask.promise);
    taskGet.mockClear(); diaryGet.mockClear();
    store.select(MAY31); diary.select(MAY31); store.watchWeeks(mayWeeks); diary.watchWeeks(mayWeeks);
    expect(store.snapshot().weeks['2024-04-29']?.load).toBe('loading');
    expect(taskGet.mock.calls.map(([f]) => f).sort()).toEqual(['2024-04-29', '2024-05-06', '2024-05-13', '2024-05-20', '2024-05-27']);
    expect(diaryGet.mock.calls.map(([f]) => f).sort()).toEqual(['2024-04-29', '2024-05-06', '2024-05-13', '2024-05-20']);
    pendingTask.resolve(weekOf('2024-04-29')); await flush();
    expect(store.snapshot().weeks['2024-05-06']?.data?.days[0]?.tasks).toHaveLength(2);
    expect(diary.snapshot().entries[MAY7]?.text).toBe('远端日记');
  });

  it('keeps the cat greeting off tasks while today week is loading or failed after a rename', { meta: { guards: ['R396.29'] } }, async () => {
    const delayed = deferred<Week>();
    const get = vi.fn().mockResolvedValueOnce(weekOf(MAY31, [task])).mockReturnValueOnce(delayed.promise);
    const store = createTodayStore({ get, put: async () => task }, MAY31);
    store.show(MAY31); await flush();
    expect(todayLine(activeTasks(store.snapshot(), MAY31))).toBe('今天有 1 件事，已经做完 0 件。');
    store.refresh({ id: task.id, day: MAY31, scope: 'day' });
    const week = store.snapshot().weeks[mondayOf(MAY31)];
    expect(week?.load).toBe('loading');
    expect(week?.load === 'ready' ? todayLine(activeTasks(store.snapshot(), MAY31)) : undefined).toBeUndefined();
    delayed.reject(new Error('offline')); await flush();
    expect(store.snapshot().weeks[mondayOf(MAY31)]?.load).toBe('failed');
  });

  it('cancels a slow 检查这张 over a month round-trip even after returning to day', { meta: { guards: ['R396.26'] } }, async () => {
    const store = createTodayStore({ get: async (d) => weekOf(d, [task]), put: async () => task }, MAY31);
    store.show(MAY31); await flush();
    const token = store.checkToken(), photo = deferred<Photo>();
    let navigated = 0;
    const p = openWorksheetInCheck({
      photo: { name: '1.jpg', url: '/api/photos/1.jpg' }, isBusy: () => isCheckBusy('pick'),
      stillHere: () => store.checkToken() === token, fetchPhoto: () => photo.promise,
      applyPhoto: () => true, navigate: () => { navigated += 1; }, onError: () => undefined, inFlight: { current: false },
    });
    store.setDayShown(false); store.setDayShown(true);
    photo.resolve({ base64: 'AAA=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' });
    expect(await p).toBe('stale'); expect(navigated).toBe(0);
  });
});
