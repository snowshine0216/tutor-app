import { afterEach, expect, it, vi } from 'vitest';
import type { Task, Week } from './api';
import { day, task } from './fixtures.test-helper';
import { createTodayStore } from './store';
import { attachTodayListeners } from './useToday';

const week = (): Week => ({ days: [{ day, tasks: [task] }] });

const makeDom = () => {
  const docListeners = new Map<string, Set<() => void>>();
  const winListeners = new Map<string, Set<() => void>>();
  const on = (map: Map<string, Set<() => void>>) => (name: string, fn: () => void) => { map.set(name, new Set([...(map.get(name) ?? []), fn])); };
  const off = (map: Map<string, Set<() => void>>) => (name: string, fn: () => void) => { map.get(name)?.delete(fn); };
  const emit = (map: Map<string, Set<() => void>>, name: string) => map.get(name)?.forEach((fn) => fn());
  const doc = { visibilityState: 'visible', addEventListener: on(docListeners), removeEventListener: off(docListeners) };
  const win = { addEventListener: on(winListeners), removeEventListener: off(winListeners) };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  return {
    hide: () => { doc.visibilityState = 'hidden'; emit(docListeners, 'visibilitychange'); },
    show: () => { doc.visibilityState = 'visible'; emit(docListeners, 'visibilitychange'); },
    pagehide: () => emit(winListeners, 'pagehide'),
  };
};

const runPagehideCheck = (dom: ReturnType<typeof makeDom>, store: ReturnType<typeof createTodayStore>, put: ReturnType<typeof vi.fn>) => {
  const row = store.actions(day, task);
  row.type('note', '离开前要保存');
  row.compose('note');
  row.type('note', '离开前要保存pin', true);
  expect(put).not.toHaveBeenCalled();
  expect(store.snapshot().visible).toBe(true);
  dom.pagehide();
  expect(store.snapshot().visible).toBe(false);
  expect(put).toHaveBeenCalledExactlyOnceWith(task.id, day, { note: '离开前要保存' });
  dom.show();
  expect(store.snapshot().visible).toBe(true);
  dom.hide();
  expect(store.snapshot().visible).toBe(false);
};

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('sends unsaved text immediately on pagehide and marks the page hidden',
  { meta: { guards: ['R387.20'] } }, () => {
    vi.useFakeTimers();
    const dom = makeDom();
    const put = vi.fn(async (_id: string, _day: string, patch: Partial<Task>) => ({ ...task, ...patch }));
    const store = createTodayStore({ get: async () => week(), put }, day);
    const detach = attachTodayListeners(store);
    try { runPagehideCheck(dom, store, put); } finally { detach(); }
  });
