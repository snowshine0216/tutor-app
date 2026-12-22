import type { Phase } from '../talk/useVoiceChat';
import { arm, claim, invalidate, NAV_START, visitToken, type NavState, type Where } from './auto-conversation';

// The decision core of useNavIntent as a pure reducer (the hook only feeds it events). reading.next.listen: only 下一题 to a
// DIFFERENT question arms the one-use intent (T107 review #1); every other move, a new photo, auto-off, a child turn or a stop
// that is not the Read's own invalidates it. The bounded model (navigation-model.test.ts) runs this same reducer.
export type Via = 'next' | 'forward';
export type NavCore = { nav: NavState; at: Where; phase: Phase; said: string; ownStop: boolean };
export type NavEvent =
  | { type: 'render'; at: Where }
  | { type: 'auto'; auto: boolean }
  | { type: 'phase'; phase: Phase }
  | { type: 'said'; said: string }
  | { type: 'move' }
  | { type: 'go'; via: Via; auto: boolean; to: number }
  | { type: 'ownStop' }
  | { type: 'unmount' };

export const navStart = (at: Where, phase: Phase, said: string): NavCore => ({ nav: NAV_START, at, phase, said, ownStop: false });
const dropped = (c: NavCore): NavCore => ({ ...c, nav: invalidate(c.nav) });

export const navReduce = (c: NavCore, e: NavEvent): NavCore => {
  switch (e.type) {
    case 'render': return { ...(c.at.lesson === e.at.lesson ? c : dropped(c)), at: e.at };
    case 'auto': return e.auto ? c : dropped(c);
    case 'phase': return phaseChange(c, e.phase);
    case 'said': return { ...(e.said !== '' && e.said !== c.said ? dropped(c) : c), said: e.said };
    case 'go': return goTo(dropped(c), e);
    case 'ownStop': return { ...c, ownStop: true };
    default: return dropped(c); // move, unmount
  }
};

const goTo = (c: NavCore, e: Extract<NavEvent, { type: 'go' }>): NavCore =>
  e.via === 'next' && e.auto && e.to !== c.at.question ? { ...c, nav: arm(c.nav, { lesson: c.at.lesson, question: e.to }) } : c;

const phaseChange = (c: NavCore, phase: Phase): NavCore => {
  const ended = c.phase !== 'idle' && phase === 'idle';
  const next = { ...c, phase };
  if (!ended) return next;
  return c.ownStop ? { ...next, ownStop: false } : dropped(next); // she ended it, or the mic or socket failed
};

export const navClaim = (c: NavCore): { core: NavCore; token?: string } => {
  const r = claim(c.nav, c.at);
  return { core: { ...c, nav: r.state }, ...(r.token ? { token: r.token } : {}) };
};
export const navToken = (c: NavCore): string => visitToken(c.nav, c.at);
