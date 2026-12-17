import { expect, it } from 'vitest';
import { initialRelayState, isLiveGeneration, transitionRelay, type RelayEvent, type RelayState } from './relay-state';

// Exhaustive event sequences up to length six. One timer tick stands for exactly
// eight seconds; output is the first nonempty audio frame. Captions alone are not
// an audible response. No provider progress/fairness is assumed. Reconnect is a
// fresh relay (tested at the adapter boundary), photo/open advances generation.
const alphabet = ['open', 'turn', 'output', 'lateCaption', 'interrupt', 'tick', 'close'] as const;
type Input = typeof alphabet[number];
type Fault = 'silent-timeout' | 'stale-caption' | undefined;
const search = (fault?: Fault) => {
  let visited = 0;
  let counterexample: readonly Input[] | undefined;
  let limit = 6;
  const walk = (state: RelayState, path: readonly Input[], waiting: boolean) => {
    visited += 1;
    if (path.length === limit || counterexample) return;
    for (const input of alphabet) {
      const trace = [...path, input];
      if (input === 'lateCaption') {
        // Independent oracle: a retired generation cannot publish any caption.
        const publishes = fault === 'stale-caption' || isLiveGeneration(state, state.generation - 1);
        if (publishes) { counterexample = trace; return; }
        walk(state, trace, waiting); continue;
      }
      const event: RelayEvent = input === 'tick' ? { type: 'timeout', generation: state.generation }
        : input === 'output' ? { type: 'output', generation: state.generation } : { type: input };
      const next = transitionRelay(state, event);
      const effects = fault === 'silent-timeout' ? next.effects.filter((e) => e !== 'warnTimeout') : next.effects;
      // The oracle tracks the obligation separately from the implementation state.
      if (input === 'tick' && waiting && !effects.includes('warnTimeout')) { counterexample = trace; return; }
      const obligation = input === 'turn' ? !state.closed
        : ['open', 'output', 'interrupt', 'close', 'tick'].includes(input) ? false : waiting;
      if (next.state.closed && next.state.waiting) { counterexample = trace; return; }
      walk(next.state, trace, obligation);
      if (counterexample) return;
    }
  };
  if (fault) {
    for (limit = 1; limit <= 6 && !counterexample; limit += 1) walk(initialRelayState, [], false);
  } else walk(initialRelayState, [], false);
  return { visited, counterexample };
};
it('B18 all 137257 bounded voice traces meet deadline, cancellation and generation invariants', () => {
  expect(search()).toEqual({ visited: 137257, counterexample: undefined });
});
it('B18 silent-timeout negative control yields a reproducible counterexample', () => {
  const result = search('silent-timeout');
  expect(result.counterexample).toBeDefined();
  expect(result.counterexample?.slice(-2)).toEqual(['turn', 'tick']);
});
it('B18 stale-caption negative control yields a reproducible counterexample', () => {
  expect(search('stale-caption').counterexample).toEqual(['lateCaption']);
});
it('B17 transitions preserve their immutable inputs and ignore stale deadline callbacks', () => {
  const state = Object.freeze({ generation: 2, closed: false, waiting: true });
  expect(transitionRelay(state, { type: 'timeout', generation: 1 })).toEqual({ state, effects: [] });
  expect(state.waiting).toBe(true);
});

it('checks late audio across a cancelled turn with and without a fresh start marker', () => {
  for (const retired of [0, 1, 3]) for (const fresh of [false, true]) {
    const next = (s: RelayState, e: RelayEvent) => transitionRelay(s, e).state;
    const turn = next(initialRelayState, { type: 'turn' });
    let state = next(next(turn, { type: 'cancel' }), { type: 'turn' });
    for (let i = 0; i < retired; i++) state = next(state, { type: 'output', generation: 0 });
    expect(state.waiting).toBe(true);
    if (fresh) {
      state = next(state, { type: 'audioStarted', generation: 0 });
      state = next(state, { type: 'output', generation: 0 });
    }
    const end = transitionRelay(state, { type: 'timeout', generation: 0 });
    expect(end.effects.includes('warnTimeout')).toBe(!fresh);
  }
});
