import { expect, it } from 'vitest';
import { initialRelayState, initialTurnState, nextTurn, replaceStaleNoteTools, transitionRelay, type RelayEvent } from './relay-state';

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

it('SAFE: turn counter moves on non-blank final userText, interrupt, focus change and say, and ignores interim, blank, ignored echo, focus echo and toolResult', { meta: { guards: ['R330.77'] } }, () => {
  const s0 = initialTurnState;
  expect(nextTurn(s0, { type: 'userText', text: 'hi', final: false })).toBe(s0);
  expect(nextTurn(s0, { type: 'userText', text: '   ', final: true })).toBe(s0);
  expect(nextTurn(s0, { type: 'userText', text: '跳过', final: true, ignored: true })).toBe(s0);
  expect(nextTurn(s0, { type: 'focus', n: 1, current: 1 })).toBe(s0);
  expect(nextTurn(s0, { type: 'toolResult' })).toBe(s0);
  const s1 = nextTurn(s0, { type: 'userText', text: '怎么算', final: true });
  expect([s1.seq, s1.focusSeq, s1.reason]).toEqual([1, 0, 'new']);
  const s2 = nextTurn(s1, { type: 'interrupt' });
  expect([s2.seq, s2.focusSeq, s2.reason]).toEqual([2, 0, 'stop']);
  const s3 = nextTurn(s2, { type: 'focus', n: 2, current: 1 });
  expect([s3.seq, s3.focusSeq, s3.reason]).toEqual([3, 1, 'new']);
  const s4 = nextTurn(s3, { type: 'say' });
  expect([s4.seq, s4.focusSeq, s4.reason]).toEqual([4, 1, 'new']);
});

it('SAFE: turn counter separates unanswered speech and direct replies', { meta: { guards: ['R331.3'] } }, () => {
  const s0 = initialTurnState;
  const s1 = nextTurn(s0, { type: 'userText', text: '嗯？', final: true, direct: false });
  expect([s1.seq, s1.hardSeq, s1.reason]).toEqual([1, 0, 'speech']);
  const s2 = nextTurn(s1, { type: 'userText', text: '再读一遍', final: true, direct: true });
  expect([s2.seq, s2.hardSeq, s2.reason]).toEqual([2, 1, 'new']);
});

it('SAFE: the newest delivered verdict of each question makes only older verdicts of that question stale', { meta: { guards: ['R331.15'] } }, () => {
  const s0 = initialTurnState;
  const verdict = (id: string, right?: boolean) => ({ callId: id, output: right === undefined ? { checked: false } : { right } });
  const check = (n: number) => ({ name: 'check_answer', args: { n } });
  const record = (id: number) => ({ name: 'record_attempt', args: { source: 'practice', id } });
  const b1 = nextTurn(s0, { type: 'batch' });
  const b2 = nextTurn(b1, { type: 'batch' });
  const none = nextTurn(b2, { type: 'delivered', calls: [check(1)], out: [verdict('x')], started: b2 });
  expect(none.verdicts).toEqual({});
  const d2 = nextTurn(none, { type: 'delivered', calls: [check(1), record(1)], out: [verdict('b', true), verdict('c', false)], started: b2 });
  expect(d2.verdicts).toEqual({ 'check:1': 2, 'record:practice:1': 2 });
  const older = nextTurn(d2, { type: 'delivered', calls: [check(1)], out: [verdict('a', false)], started: b1 });
  expect(older.verdicts['check:1']).toBe(2);
  const late = replaceStaleNoteTools([check(1), check(2), record(1), record(2)], ['p', 'q', 'r', 's'].map((id) => verdict(id, false)), b1, d2);
  expect(late.map((o) => 'stale' in o.output)).toEqual([true, false, true, false]);
});
