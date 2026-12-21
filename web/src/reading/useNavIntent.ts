import { useCallback, useEffect, useRef } from 'react';
import type { Phase } from '../talk/useVoiceChat';
import { arm, claim, invalidate, NAV_START, visitToken, type Where } from './auto-conversation';

// reading.next.listen glue: owns the one-use navigation intent and the lifecycle events that invalidate it.
// `childSaid` changes whenever the child speaks; `ownStop` marks the stop a manual Read makes itself.
export const useNavIntent = (at: Where, auto: boolean, phase: Phase, childSaid: string) => {
  const state = useRef(NAV_START);
  const here = useRef(at);
  const ownStop = useRef(false);
  const lastPhase = useRef(phase);
  const lastSaid = useRef(childSaid);
  if (here.current.lesson !== at.lesson) state.current = invalidate(state.current); // a new photo
  here.current = at;
  const drop = useCallback(() => { state.current = invalidate(state.current); }, []);

  useEffect(() => { if (!auto) drop(); }, [auto, drop]);
  useEffect(() => {
    const was = lastPhase.current;
    lastPhase.current = phase;
    if (was === 'idle' || phase !== 'idle') return;
    if (ownStop.current) ownStop.current = false; else drop(); // she ended it, or the mic or socket failed
  }, [phase, drop]);
  useEffect(() => {
    if (childSaid !== '' && childSaid !== lastSaid.current) drop();
    lastSaid.current = childSaid;
  }, [childSaid, drop]);
  useEffect(() => drop, [drop]); // unmount

  return {
    drop,
    move: useCallback(() => drop(), [drop]),
    arrive: useCallback((question: number) => { state.current = arm(state.current, { lesson: here.current.lesson, question }); }, []),
    markOwnStop: useCallback(() => { ownStop.current = true; }, []),
    claim: useCallback((): string | undefined => {
      const result = claim(state.current, here.current);
      state.current = result.state;
      return result.token;
    }, []),
    token: useCallback(() => visitToken(state.current, here.current), []),
  };
};
