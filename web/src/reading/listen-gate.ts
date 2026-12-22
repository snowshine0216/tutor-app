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

export const createGate = (initial: boolean): Gate => {
  const state = { settled: initial, generation: 0, held: undefined as (() => void) | undefined };
  return {
    settled: () => state.settled,
    generation: () => state.generation,
    hold: (fire) => { state.held = fire; },
    set: (settled) => {
      state.settled = settled;
      const fire = settled ? state.held : undefined;
      if (fire) { state.held = undefined; fire(); }
    },
    cancel: () => { state.generation += 1; state.held = undefined; },
    drop: () => { state.held = undefined; },
  };
};

// One gate per mounted reader. The binding is written and released in an effect, after the render that changed it has
// committed and the reader's refs (active question, chat) are current, never during render. Unmount cancels.
export const useListenGate = (settled: boolean): Gate => {
  const gate = useRef<Gate>(undefined as unknown as Gate);
  gate.current ??= createGate(settled);
  const g = gate.current;
  useEffect(() => { g.set(settled); }, [g, settled]);
  useEffect(() => () => g.cancel(), [g]);
  return g;
};

export type Invalidation = { auto: boolean; lesson: string; said: string; question: number; phase: string };

// auto, a new photo or lesson, and a child turn void every playback and held start; a question or chat phase change drops the
// held one (a playback begun after the change belongs to the new visit).
export const useGateInvalidation = (gate: Gate, on: Invalidation) => {
  useEffect(() => { gate.cancel(); }, [gate, on.auto, on.lesson, on.said]);
  useEffect(() => { gate.drop(); }, [gate, on.question, on.phase]);
};
