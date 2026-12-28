import type { Patch, Task } from './api';

export type Result = { patch: Patch; task: Task } | { patch: Patch; code: number };
export type Flight = { patches: Patch[]; results: Map<Patch, Result> };

const fields = (patch: Patch) => Object.keys(patch) as (keyof Patch)[];
export const unsentFields = (patch: Patch, sent?: Patch): Patch =>
  Object.fromEntries(fields(patch).filter((field) => patch[field] !== sent?.[field]).map((field) => [field, patch[field]]));

export const uncovered = (patch: Patch, later: readonly Result[]) =>
  fields(patch).some((field) => !later.some((result) => 'task' in result && field in result.patch));

// Once both requests settle, restore the latest intent for fields the server could have written out of order.
export const competingFields = (patches: readonly Patch[], sent: Patch): Patch =>
  Object.fromEntries(fields(sent).filter((field) =>
    patches.filter((patch) => field in patch).length > 1).map((field) => [field, sent[field]]));
