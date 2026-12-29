import { afterEach, expect, it, vi } from 'vitest';
import { createTodayStore } from './store';
import { useParentTasks } from './useParentTasks';
import { checkInvariants, createWorld, makeTimerTracker, rng } from './unsaved-review2.test-helper';
import { stepWorld } from './unsaved-review2.parent.test-helper';

type Cleanup = (() => void) | undefined;
const rt = vi.hoisted(() => ({
  states: [] as unknown[], refs: [] as { current: unknown }[],
  deps: [] as (unknown[] | undefined)[], cleanups: [] as Cleanup[],
  queued: [] as (() => void)[], s: 0, r: 0, e: 0,
}));

vi.mock('react', () => ({
  useState: <T,>(init: T | (() => T)) => {
    const k = rt.s++;
    if (!(k in rt.states)) rt.states[k] = typeof init === 'function' ? (init as () => T)() : init;
    return [rt.states[k] as T, (next: T | ((prev: T) => T)) => {
      rt.states[k] = typeof next === 'function' ? (next as (prev: T) => T)(rt.states[k] as T) : next;
    }] as const;
  },
  useRef: <T,>(init: T) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++] as { current: T }; },
  useEffect: (fn: () => void | (() => void), deps: unknown[]) => {
    const k = rt.e++;
    if (rt.deps[k] && !rt.deps[k]!.some((d, i) => d !== deps[i])) return;
    rt.deps[k] = deps;
    rt.queued.push(() => { rt.cleanups[k]?.(); const c = fn(); rt.cleanups[k] = typeof c === 'function' ? c : undefined; });
  },
}));

const clearSlots = () => { rt.states.length = 0; rt.refs.length = 0; rt.deps.length = 0; rt.cleanups.length = 0; rt.queued.length = 0; };
const mount = (store: ReturnType<typeof createTodayStore>) => {
  clearSlots();
  const render = () => {
    rt.s = 0; rt.r = 0; rt.e = 0;
    const api = useParentTasks(store);
    const run = [...rt.queued]; rt.queued.length = 0; run.forEach((fn) => fn());
    return api;
  };
  const unmount = () => { rt.cleanups.forEach((c) => c?.()); clearSlots(); };
  return { render, unmount };
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const runSeed = async (seed: number, timers: ReturnType<typeof makeTimerTracker>, fetchMock: ReturnType<typeof vi.fn>) => {
  const pick = rng(seed);
  const w = createWorld(mount, timers);
  for (const step of Array.from({ length: 30 }, (_, i) => i)) {
    const action = pick(14);
    if (action === 7) await vi.advanceTimersByTimeAsync(600);
    else await stepWorld(w, action, pick, fetchMock);
    await Promise.resolve();
    await Promise.resolve();
    checkInvariants(w, seed, step);
  }
  w.parent.unmount();
};

it('keeps IME chosen texts, hidden refusals, date changes and parent notices truthful across 120 seeded histories',
  async () => {
    vi.useFakeTimers();
    const timers = makeTimerTracker();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (const seed of Array.from({ length: 120 }, (_, i) => 162_200 + i)) {
        await runSeed(seed, timers, fetchMock);
      }
    } finally { timers.restore(); }
  }, 20_000);
