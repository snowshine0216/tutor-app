// T107 review #7(a): automatic listening waits for the current occurrence's crop binding to settle. A start that is due while
// the upload is pending is held (one slot, so it can only run once) and re-checked when the gate settles; the re-check is the
// same one a prompt start makes (still the same question, auto still on, no chat already live).
import { useRef } from 'react';

type Gate = { settled: () => boolean; hold: (fire: () => void) => void; set: (settled: boolean) => void };

export const createGate = (initial: boolean): Gate => {
  const state = { settled: initial, held: undefined as (() => void) | undefined };
  return {
    settled: () => state.settled,
    hold: (fire) => { state.held = fire; },
    set: (settled) => {
      state.settled = settled;
      const fire = settled ? state.held : undefined;
      if (fire) { state.held = undefined; fire(); }
    },
  };
};

// One gate per mounted reader; `settled` is written during render so a completion always sees the latest binding.
export const useListenGate = (settled: boolean): Gate => {
  const gate = useRef<Gate>(undefined as unknown as Gate);
  gate.current ??= createGate(settled);
  if (gate.current.settled() !== settled) gate.current.set(settled);
  return gate.current;
};
