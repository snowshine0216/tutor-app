import { expect, it } from 'vitest';
import { initialRelayState, transitionRelay, type RelayEvent } from './relay-state';

// The reducer alone: the adapter also drops late frames (relay-lifecycle.test.ts), which would hide a broken reducer.
it('keeps the reducer deadline when output arrives before the start marker after a cancel', { meta: { guards: ['R111.2'] } }, () => {
  const events: RelayEvent[] = [{ type: 'turn' }, { type: 'cancel' }, { type: 'turn' }, { type: 'output', generation: 0 }];
  const state = events.reduce((s, e) => transitionRelay(s, e).state, initialRelayState);
  expect(state.waiting).toBe(true);
  expect(transitionRelay(state, { type: 'timeout', generation: 0 }).effects).toContain('warnTimeout');
});
