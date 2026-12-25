import { expect, it } from 'vitest';
import { initialRelayState, transitionRelay, type RelayEvent } from './relay-state';

// The reducer alone: the adapter also drops late frames (relay-lifecycle.test.ts), which would hide a broken reducer.
it('keeps the reducer deadline when output arrives before the start marker after a cancel', { meta: { guards: ['R111.2'] } }, () => {
  const events: RelayEvent[] = [{ type: 'turn' }, { type: 'cancel' }, { type: 'turn' }, { type: 'output', generation: 0 }];
  const state = events.reduce((s, e) => transitionRelay(s, e).state, initialRelayState);
  expect(state.waiting).toBe(true);
  expect(transitionRelay(state, { type: 'timeout', generation: 0 }).effects).toContain('warnTimeout');
});

it('SAFE: relay-state restarts deadline on toolResult at most once per live waiting turn', { meta: { guards: ['R330.73'] } }, () => {
  const toolEv = (generation = 0): RelayEvent => ({ type: 'toolResult', generation });
  const waiting = transitionRelay(initialRelayState, { type: 'turn' }).state;
  const first = transitionRelay(waiting, toolEv(0));
  expect(first.effects).toEqual(['armDeadline']);
  expect(transitionRelay(first.state, toolEv(0)).effects).toEqual([]);
  expect(transitionRelay(waiting, toolEv(1)).effects).toEqual([]);
  expect(transitionRelay(initialRelayState, toolEv(0)).effects).toEqual([]);
  const nextTurn = transitionRelay(first.state, { type: 'turn' }).state;
  expect(transitionRelay(nextTurn, toolEv(0)).effects).toEqual(['armDeadline']);
});
