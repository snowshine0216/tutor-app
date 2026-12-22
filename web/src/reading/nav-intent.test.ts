import { describe, expect, it } from 'vitest';
import { navClaim, navReduce, navStart, type NavCore, type NavEvent } from './nav-intent-core';
import { arm, claim, invalidate, NAV_START, pickCompletion, visitToken } from './auto-conversation';

const q2 = { lesson: 'L1', question: 2 };

describe('reading.next.listen: one-use navigation intent', () => {
  it('reading.next.listen: the destination question claims the intent once, with a visit token', () => {
    const first = claim(arm(NAV_START, q2), q2);
    expect(first.token).toBe(visitToken(first.state, q2));
    expect(claim(first.state, q2).token).toBeUndefined();
  });

  it.each([
    ['another question', { lesson: 'L1', question: 1 }],
    ['another lesson (new photo)', { lesson: 'L2', question: 2 }],
  ])('reading.next.listen: %s cannot claim it', (_name, where) => {
    expect(claim(arm(NAV_START, q2), where).token).toBeUndefined();
  });

  it('reading.next.listen: a move, child turn, stop, auto-off or unmount invalidates it', () => {
    expect(claim(invalidate(arm(NAV_START, q2)), q2).token).toBeUndefined();
  });

  it('reading.next.listen: a token from an earlier visit (A to B to A) no longer matches the current one', () => {
    const visit = claim(arm(NAV_START, q2), q2);
    const back = arm(invalidate(visit.state), q2);
    expect(visitToken(back, q2)).not.toBe(visit.token);
  });

  it('reading.next.listen: a claimed Read keeps its completion even when it interrupted a chat, an ordinary Read does not', () => {
    expect(pickCompletion(true, 'claimed', 'ordinary')).toBe('claimed');
    expect(pickCompletion(true, undefined, 'ordinary')).toBeUndefined();
    expect(pickCompletion(false, undefined, 'ordinary')).toBe('ordinary');
  });
});

// T107 review #1: the reducer behind useNavIntent. Only 下一题 to a different question arms the intent.
const run = (events: NavEvent[], core: NavCore = navStart({ lesson: 'L1', question: 1 }, 'live', '')) => events.reduce(navReduce, core);
const onQ = (question: number): NavEvent => ({ type: 'render', at: { lesson: 'L1', question } });
const claimed = (core: NavCore) => navClaim(core).token;

describe('T107 review #1: only 下一题 to another question arms the listen intent', () => {
  it('T107 review #1: 下一题 to a different question arms it and the destination claims it once', () => {
    const core = run([{ type: 'go', via: 'next', auto: true, to: 2 }, onQ(2)]);
    const first = navClaim(core);
    expect(first.token).toBeDefined();
    expect(claimed(first.core)).toBeUndefined();
  });

  it('T107 review #1: a knowledge point to its question (same question) does not arm', { meta: { guards: ['R201.1'] } }, () => {
    expect(claimed(run([{ type: 'go', via: 'forward', auto: true, to: 1 }, onQ(1)]))).toBeUndefined();
  });

  it.each([
    ['a forward move that happens to land on another question', { type: 'go', via: 'forward', auto: true, to: 2 }, 2],
    ['下一题 that lands on the same question', { type: 'go', via: 'next', auto: true, to: 1 }, 1],
    ['下一题 with auto off', { type: 'go', via: 'next', auto: false, to: 2 }, 2],
  ] as const)('T107 review #1: %s does not arm', (_name, go, shown) => {
    expect(claimed(run([go, onQ(shown)]))).toBeUndefined();
  });

  it('T107 review #1: a same-question move or 上一步 invalidates an outstanding intent', { meta: { guards: ['R201.2'] } }, () => {
    const armed: NavEvent[] = [{ type: 'go', via: 'next', auto: true, to: 2 }, onQ(2)];
    expect(claimed(run([...armed, { type: 'go', via: 'forward', auto: true, to: 2 }]))).toBeUndefined();
    expect(claimed(run([...armed, { type: 'move' }]))).toBeUndefined();
  });

  it('T107 review #1: a stop the Read made itself keeps the intent, her own end, a child turn, auto-off and a new photo drop it', () => {
    const live = run([{ type: 'go', via: 'next', auto: true, to: 2 }, onQ(2)]);
    expect(claimed(run([{ type: 'ownStop' }, { type: 'phase', phase: 'idle' }], live))).toBeDefined();
    expect(claimed(run([{ type: 'phase', phase: 'idle' }], live))).toBeUndefined();
    expect(claimed(run([{ type: 'said', said: 'cat' }], live))).toBeUndefined();
    expect(claimed(run([{ type: 'auto', auto: false }], live))).toBeUndefined();
    expect(claimed(run([{ type: 'render', at: { lesson: 'L2', question: 2 } }], live))).toBeUndefined();
  });
});
