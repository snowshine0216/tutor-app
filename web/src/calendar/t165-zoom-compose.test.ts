import { describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { day as DAY } from '../today/fixtures.test-helper';
import { createTodayStore } from '../today/store';
import { unsavedItems } from '../today/unsaved';
import type { ParentTasks } from '../today/useParentTasks';
import type { CalendarZoom } from './dates';
import { useTodayView } from './useTodayView';

const stateBox = vi.hoisted(() => ({ zoom: 'day' as string }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  useLayoutEffect: () => undefined,
}));
vi.mock('../keep', () => ({
  useKept: <T,>(_k: string, init: T) => [stateBox.zoom as unknown as T, (next: T) => { stateBox.zoom = next as string; }] as const,
}));

const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const noop = () => undefined;

const makeSetup = () => {
  const puts: string[] = [];
  const todayStore = createTodayStore({ get: async () => ({ days: [{ day: DAY, tasks: [] }] }), put: async () => { throw new Error('unused'); } }, DAY);
  const diaryStore = createDiaryStore({
    get: async () => ({ days: [] }),
    put: async (d, b) => { puts.push(b.text); return { day: d, text: b.text, version: puts.length, merged: false }; },
  }, DAY);
  const parent = { leaveDay: noop } as unknown as ParentTasks;
  const cal = (zoom: CalendarZoom) => {
    stateBox.zoom = zoom;
    return useTodayView({ state: todayStore.snapshot(), store: todayStore }, { state: diaryStore.snapshot(), store: diaryStore }, parent);
  };
  return { todayStore, diaryStore, puts, cal };
};

const checkZoomParks = async (target: 'week' | 'month') => {
  const { todayStore, diaryStore, puts, cal } = makeSetup();
  todayStore.show(DAY); diaryStore.show(DAY); await flush();
  diaryStore.compose(DAY);
  diaryStore.type(DAY, 'ni', true);
  cal('day').onZoom(target);
  expect(stateBox.zoom).toBe(target);
  expect(puts, target).toEqual([]);
  expect(diaryStore.snapshot().entries[DAY]?.hold, target).toBe('draft');
  todayStore.setDayShown(false);
  expect(unsavedItems(todayStore.snapshot(), diaryStore.snapshot().entries), target).toMatchObject([
    { kind: 'diary', key: DAY, text: expect.stringContaining('的日记还没保存。') },
  ]);
};

const checkNormalComposeEnd = async () => {
  const { todayStore, diaryStore, puts, cal } = makeSetup();
  todayStore.show(DAY); diaryStore.show(DAY); await flush();
  diaryStore.compose(DAY);
  diaryStore.type(DAY, 'ni', true);
  cal('day').onZoom('week');
  diaryStore.type(DAY, '你好', false);
  diaryStore.flush(DAY);
  await flush();
  expect(puts).toEqual(['你好']);
  expect(diaryStore.snapshot().entries[DAY]?.status).toBe('saved');
};

describe('T165 follow-up: zoom while composing in diary', () => {
  it('parks an open Chinese syllable when zooming to 周 or 月 without compositionend and never saves a normal compositionend twice', { meta: { guards: ['R397.41'] } }, async () => {
    await checkZoomParks('week');
    await checkZoomParks('month');
    await checkNormalComposeEnd();
  });
});
