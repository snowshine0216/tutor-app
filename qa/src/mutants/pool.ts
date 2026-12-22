// A small bounded pool with stable output, for the targeted mutations.
type Settled<R> = { ok: true; value: R } | { ok: false; error: unknown };

// Emits the successful results that no unfinished or failed item precedes, each once.
const inOrder = <R>(settled: readonly (Settled<R> | undefined)[], emit: (result: R) => void) => {
  let emitted = 0;
  return () => {
    for (let s = settled[emitted]; s?.ok; s = settled[emitted]) { emit(s.value); emitted += 1; }
  };
};

/**
 * Runs `work` over the items in order, at most `limit` at once, and emits each result once all before it have been
 * emitted. A failure stops new work; after the running work ends, the failure first in item order is thrown.
 */
export const pooled = async <T, R>(
  items: readonly T[], limit: number, work: (item: T, index: number) => Promise<R>, emit: (result: R) => void,
): Promise<R[]> => {
  const settled: (Settled<R> | undefined)[] = items.map(() => undefined);
  let next = 0;
  const flush = inOrder(settled, emit);
  let failed = false;
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const i = next++;
      try { settled[i] = { ok: true, value: await work(items[i], i) }; }
      catch (error) { settled[i] = { ok: false, error }; failed = true; }
      flush();
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  const first = settled.find((s) => s && !s.ok);
  if (first && !first.ok) throw first.error;
  return settled.map((s) => (s as { value: R }).value);
};
