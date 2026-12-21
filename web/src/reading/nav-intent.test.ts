import { describe, expect, it } from 'vitest';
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
