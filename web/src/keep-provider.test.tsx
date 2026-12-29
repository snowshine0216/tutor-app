import { expect, it, vi } from 'vitest';

type Effect = () => void | (() => void);
const rt = vi.hoisted(() => ({
  state: undefined as unknown,
  pending: undefined as unknown,
  refs: [] as { current: unknown }[],
  r: 0,
  ctx: undefined as unknown,
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    createContext: <T,>(v: T) => { rt.ctx = actual.createContext(v); return rt.ctx; },
    useContext: () => rt.ctx,
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    useMemo: <T,>(fn: () => T) => fn(),
    useRef: <T,>(init: T) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++] as { current: T }; },
    useState: <T,>(init: T) => {
      if (rt.state === undefined) { rt.state = init; rt.pending = init; }
      const set = (next: T) => { rt.pending = next; };
      return [rt.state as T, set] as const;
    },
    useEffect: (fn: Effect) => { fn(); },
  };
});

import { KeepProvider, type Store } from './keep';

const render = () => {
  rt.r = 0;
  const el = KeepProvider({ children: null }) as unknown as { props: { value: { all: Store; read: () => Store; update: (fn: (s: Store) => Store) => void } } };
  return el.props.value;
};

it('keeps every update between renders even when an older state renders again', { meta: { guards: ['R391.42'] } }, () => {
  rt.state = undefined; rt.pending = undefined; rt.refs = [];
  const first = render();
  first.update((s) => ({ ...s, a: 1 }));
  first.update((s) => ({ ...s, b: 2 }));
  expect(first.read()).toEqual({ a: 1, b: 2 });
  // Simulate React re-rendering with an older snapshot while updates are still queued.
  const staleRender = render();
  staleRender.update((s) => ({ ...s, c: 3 }));
  expect(staleRender.read()).toEqual({ a: 1, b: 2, c: 3 });
  rt.state = rt.pending;
  const flushed = render();
  expect(flushed.all).toEqual({ a: 1, b: 2, c: 3 });
  expect(flushed.read()).toEqual({ a: 1, b: 2, c: 3 });
});
