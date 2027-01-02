// Tiny React hook runtime helper for unit testing diary media hooks without jsdom.
type HookRuntime = {
  active: boolean;
  states: unknown[];
  refs: Array<{ current: unknown }>;
  deps: Array<unknown[] | undefined>;
  cleanups: Array<(() => void) | undefined>;
  queued: Array<() => void>;
  s: number;
  r: number;
  e: number;
};

export const createHookRuntime = (): HookRuntime => ({
  active: false, states: [], refs: [], deps: [], cleanups: [], queued: [], s: 0, r: 0, e: 0,
});

export const resetHookRuntime = (rt: HookRuntime) => {
  rt.active = false;
  rt.states.length = 0; rt.refs.length = 0; rt.deps.length = 0;
  rt.cleanups.forEach((c) => c?.()); rt.cleanups.length = 0; rt.queued.length = 0;
};

export const runInHookRuntime = <T,>(rt: HookRuntime, fn: () => T): T => {
  rt.active = true; rt.s = 0; rt.r = 0; rt.e = 0;
  try {
    const out = fn();
    rt.queued.splice(0).forEach((cb) => cb());
    return out;
  } finally { rt.active = false; }
};

export const hookState = <T,>(rt: HookRuntime, init: T | (() => T)) => {
  const k = rt.s++;
  if (!(k in rt.states)) rt.states[k] = typeof init === 'function' ? (init as () => T)() : init;
  const set = (n: T | ((p: T) => T)) => { rt.states[k] = typeof n === 'function' ? (n as (p: T) => T)(rt.states[k] as T) : n; };
  return [rt.states[k] as T, set] as const;
};

export const hookRef = <T,>(rt: HookRuntime, init: T) => {
  rt.refs[rt.r] ??= { current: init };
  return rt.refs[rt.r++] as { current: T };
};

export const hookEffect = (rt: HookRuntime, fn: () => void | (() => void), deps: unknown[]) => {
  const k = rt.e++;
  if (rt.deps[k] && !rt.deps[k]!.some((d, i) => d !== deps[i])) return;
  rt.deps[k] = deps;
  rt.queued.push(() => { rt.cleanups[k]?.(); const c = fn(); rt.cleanups[k] = typeof c === 'function' ? c : undefined; });
};

export const flushMicrotasks = async (n = 8) => { for (let i = 0; i < n; i += 1) await Promise.resolve(); };

export const createDeferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
