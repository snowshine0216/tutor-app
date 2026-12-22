import { useCallback, useEffect, useRef } from 'react';
import type { Phase } from '../talk/useVoiceChat';
import { navClaim, navReduce, navStart, navToken, type NavEvent, type Via } from './nav-intent-core';
export type { Via };
import type { Where } from './auto-conversation';

type Send = (e: NavEvent) => void;

// Feed every render and every relevant change to the reducer.
const useSync = (send: Send, at: Where, auto: boolean, phase: Phase, childSaid: string) => {
  send({ type: 'render', at });
  useEffect(() => { send({ type: 'auto', auto }); }, [auto, send]);
  useEffect(() => { send({ type: 'phase', phase }); }, [phase, send]);
  useEffect(() => { send({ type: 'said', said: childSaid }); }, [childSaid, send]);
  useEffect(() => () => send({ type: 'unmount' }), [send]);
};

// reading.next.listen glue: a thin wrapper over the pure reducer in nav-intent-core.ts (which owns every decision).
// `childSaid` changes whenever the child speaks; `ownStop` marks the stop a manual Read makes itself.
export const useNavIntent = (at: Where, auto: boolean, phase: Phase, childSaid: string) => {
  const core = useRef(navStart(at, phase, childSaid));
  const send = useCallback((e: NavEvent) => { core.current = navReduce(core.current, e); }, []);
  useSync(send, at, auto, phase, childSaid);

  return {
    move: useCallback(() => send({ type: 'move' }), [send]),
    go: useCallback((via: Via, on: boolean, to: number) => send({ type: 'go', via, auto: on, to }), [send]),
    markOwnStop: useCallback(() => send({ type: 'ownStop' }), [send]),
    claim: useCallback((): string | undefined => {
      const r = navClaim(core.current);
      core.current = r.core;
      return r.token;
    }, []),
    token: useCallback(() => navToken(core.current), []),
  };
};
