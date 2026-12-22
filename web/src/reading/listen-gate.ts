// T107 review #7(a) and N5: automatic listening waits for the current occurrence's crop binding to settle. A start that is due
// while the upload is pending is held (one slot, so it can only run once) and re-checked when the gate settles; the re-check is
// the same one a prompt start makes (still the same question, auto still on, no chat already live).
//
// A completion is bound to the gate's generation when its playback begins (afterQuestion), so an invalidation that bumps the
// generation (`cancel`) voids every playback already begun and the held start. `drop` voids only the held start: a new
// playback, another question or a chat phase change leaves later playbacks startable. With nothing pending the gate is a
// pass-through: a settled completion runs at once.
import { useEffect, useRef } from 'react';

export type Gate = {
  settled: () => boolean; generation: () => number; hold: (fire: () => void) => void;
  set: (settled: boolean) => void; cancel: () => void; drop: () => void;
};

type Held = { generation: number; fire: () => void };

export const createGate = (initial: boolean): Gate => {
  const state = { settled: initial, generation: 0, held: undefined as Held | undefined };
  return {
    settled: () => state.settled,
    generation: () => state.generation,
    hold: (fire) => { state.held = { generation: state.generation, fire }; },
    set: (settled) => {
      state.settled = settled;
      if (!settled) return;
      const held = state.held;
      state.held = undefined;
      if (held?.generation === state.generation) held.fire();
    },
    cancel: () => { state.generation += 1; state.held = undefined; },
    drop: () => { state.held = undefined; },
  };
};

export type GateInput = { settled: boolean; auto: boolean; lesson: string; said: string; question: number; phase: string };
type GateEvent = 'cancel' | 'drop' | 'release';

export const gateStep = (prev: GateInput, next: GateInput): GateEvent[] => {
  const cancel = prev.auto !== next.auto || prev.lesson !== next.lesson || prev.said !== next.said;
  const drop = prev.question !== next.question || prev.phase !== next.phase;
  return [
    ...(cancel ? ['cancel' as const] : []),
    ...(drop ? ['drop' as const] : []),
    ...(!prev.settled && next.settled ? ['release' as const] : []),
  ];
};

// Only committed inputs can release a start, after the reader's question and chat refs are current.
export const useListenGate = (input: GateInput): Gate => {
  const prev = useRef(input);
  const gate = useRef<Gate | null>(null);
  const g = gate.current ??= createGate(input.settled);
  useEffect(() => {
    const events = gateStep(prev.current, input);
    prev.current = input;
    if (!input.settled) g.set(false);
    for (const event of events) {
      if (event === 'release') g.set(true);
      else g[event]();
    }
  }, [g, input]);
  useEffect(() => () => g.cancel(), [g]);
  return g;
};
