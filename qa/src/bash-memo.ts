// The state of one classifyCommand call (T109 G2). Work is shared inside it: the same folder, glob or nested command
// comes up once per working directory. It is also counted: a hook that times out does not block, so a command whose
// units run out is refused. Units, not time, so machine load never changes a decision.
// Nothing outlives the call, because the filesystem changes between commands.
// About 0.5 s of work on a quiet machine. The largest of 23 452 real commands used 98 000.
const BUDGET = 300_000;
let call: { seen: Map<string, unknown>; left: number } | undefined;

/** Charge before doing the work. Every later charge throws again, so a `catch` in between cannot go on. */
export const spend = (units: number): void => {
  if (!call) return;
  call.left -= units;
  if (call.left < 0) throw new Error('the command is too large to check');
};

export const duringOneCall = <R>(run: () => R, tooLarge: R): R => {
  const now = { seen: new Map<string, unknown>(), left: BUDGET };
  call = now;
  try {
    const result = run();
    return now.left < 0 ? tooLarge : result;
  } catch (error) {
    if (now.left < 0) return tooLarge;
    throw error;
  } finally {
    call = undefined;
  }
};

export const once = <R>(key: string, compute: () => R): R => {
  if (!call) return compute();
  if (!call.seen.has(key)) call.seen.set(key, compute());
  return call.seen.get(key) as R;
};
