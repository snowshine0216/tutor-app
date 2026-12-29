import type { Patch, TaskPutReply } from './api';

export type Result = { patch: Patch; task: TaskPutReply; gen?: number } | { patch: Patch; code: number; errorCode?: string; note?: string };
export type BatchFlight<P, R> = { items: P[]; results: Map<P, R> };

export const appendBatch = <P, R>(prev: BatchFlight<P, R> | undefined, item: P): BatchFlight<P, R> => ({
  items: [...(prev?.items ?? []), item],
  results: prev?.results ?? new Map<P, R>(),
});

export const settleBatch = <P, R>(flight: BatchFlight<P, R>, item: P, result: R): R[] | undefined => {
  flight.results.set(item, result);
  if (flight.results.size !== flight.items.length) return undefined;
  return flight.items.map((entry) => flight.results.get(entry)!);
};

const fields = (patch: Patch) => Object.keys(patch) as (keyof Patch)[];
export const unsentFields = (patch: Patch, sent?: Patch): Patch =>
  Object.fromEntries(fields(patch).filter((field) => patch[field] !== sent?.[field]).map((field) => [field, patch[field]]));

export const uncovered = (patch: Patch, later: readonly Result[]) =>
  fields(patch).some((field) => !later.some((result) => 'task' in result && field in result.patch));

// Once both requests settle, restore the latest intent for fields the server could have written out of order.
export const competingFields = (patches: readonly Patch[], sent: Patch): Patch =>
  Object.fromEntries(fields(sent).filter((field) =>
    patches.filter((patch) => field in patch).length > 1).map((field) => [field, sent[field]]));
