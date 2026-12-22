// T107 review N5: the hooks around the gate. A tiny hook runtime (refs and effects only) lets the test run a "render" and an
// "effect flush" separately, because the defect was a start fired during render, before the refs it checks were updated.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { afterQuestion } from './auto-conversation';
import { useGateInvalidation, useListenGate, type Gate, type Invalidation } from './listen-gate';

type Cleanup = (() => void) | undefined;
const rt = vi.hoisted(() => ({
  refs: [] as { current: unknown }[], deps: [] as (unknown[] | undefined)[], cleanups: [] as Cleanup[],
  queued: [] as (() => void)[], r: 0, e: 0,
}));
vi.mock('react', () => ({
  useRef: (init: unknown) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++]; },
  useEffect: (fn: () => void | (() => void), deps: unknown[]) => {
    const k = rt.e++;
    const prev = rt.deps[k];
    if (prev && !prev.some((d, i) => d !== deps[i])) return;
    rt.deps[k] = deps;
    rt.queued.push(() => { rt.cleanups[k]?.(); const c = fn(); rt.cleanups[k] = typeof c === 'function' ? c : undefined; });
  },
}));

const render = <T,>(body: () => T): T => { rt.r = 0; rt.e = 0; return body(); };
const flush = () => { const run = [...rt.queued]; rt.queued.length = 0; run.forEach(f => f()); };
const unmount = () => rt.cleanups.forEach(c => c?.());

const view = { question: 1, starts: 0 };
beforeEach(() => {
  rt.refs.length = 0; rt.deps.length = 0; rt.cleanups.length = 0; rt.queued.length = 0;
  view.question = 1; view.starts = 0;
});

const completion = (gate: Gate, question = 1) =>
  afterQuestion(question, true, () => ({ question: view.question, enabled: true, idle: true, start: () => { view.starts++; } }), gate)!;
const same: Invalidation = { auto: true, lesson: 'L1', said: '', question: 1, phase: 'idle' };
const settle = () => { render(() => useListenGate(true)); flush(); };

describe('T107 review N5: release happens in an effect, after committed state', () => {
  it('T107 review N5: a binding that settles during render starts nothing until the effects run', () => {
    const gate = render(() => useListenGate(false));
    completion(gate)();
    render(() => useListenGate(true));
    expect(view.starts).toBe(0);
    flush();
    expect(view.starts).toBe(1);
  });
  it('T107 review N5: moving from a pending question to a settled one starts neither', () => {
    const gate = render(() => useListenGate(false));
    completion(gate)();
    render(() => useListenGate(true)); // the page renders question 2; its refs are updated right after the hook call
    view.question = 2;
    flush();
    expect(view.starts).toBe(0);
  });
});

const mount = (deps: Invalidation) => {
  const gate = render(() => { const g = useListenGate(false); useGateInvalidation(g, deps); return g; });
  flush();
  return gate;
};
const rerender = (gate: Gate, deps: Invalidation) => { render(() => { useListenGate(false); useGateInvalidation(gate, deps); }); flush(); };
const cancelling: [string, Partial<Invalidation>][] = [['auto off', { auto: false }], ['lesson', { lesson: 'L2' }], ['child turn', { said: 'x' }]];
const dropping: [string, Partial<Invalidation>][] = [['question', { question: 2 }], ['chat phase', { phase: 'live' }]];

describe('T107 review N5: each invalidation cancels a held start', () => {
  it.each([...cancelling, ...dropping])('T107 review N5: %s drops the held start', (_name, patch) => {
    const gate = mount(same);
    completion(gate)();
    rerender(gate, { ...same, ...patch });
    settle();
    expect(view.starts).toBe(0);
  });
  it.each(cancelling)('T107 review N5: %s also cancels a playback that is still running', (_name, patch) => {
    const gate = mount(same);
    const done = completion(gate);
    rerender(gate, { ...same, ...patch });
    done();
    settle();
    expect(view.starts).toBe(0);
  });
  it('T107 review N5: unmount cancels the held start', () => {
    const gate = mount(same);
    completion(gate)();
    unmount();
    settle();
    expect(view.starts).toBe(0);
  });
  it('T107 review N5: a question change keeps the next visit startable', () => {
    const gate = mount(same);
    rerender(gate, { ...same, question: 2 });
    view.question = 2;
    completion(gate, 2)();
    settle();
    expect(view.starts).toBe(1);
  });
});
