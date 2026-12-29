// Pure: which examples go in a batch. Fresh, without repeats, and in a random but repeatable order.
import { hashOf } from './cards';
import type { Example } from './examples';

export type Used = { from: string; source: string; show?: string };
type BatchInput = { seed: string; count: number; candidates: readonly Example[]; all: readonly Example[]; used: readonly Used[] };

const sourceKey = (x: { from: string; source: string }) => `${x.from}|${x.source}`;

const fresh = ({ seed, candidates, all, used }: BatchInput): Example[] => {
  const sources = new Set(used.map(sourceKey));
  const shown = new Set([...used.flatMap((u) => u.show ?? []), ...all.filter((e) => sources.has(sourceKey(e))).map((e) => e.show)]);
  const order = (e: Example) => hashOf([seed, e.from, e.source, e.show]);
  const sorted = candidates.filter((e) => !sources.has(sourceKey(e)) && !shown.has(e.show))
    .map((e) => [order(e), e] as const).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, e]) => e);
  return sorted.filter((e, k) => sorted.findIndex((x) => x.show === e.show) === k);
};

export const chooseBatch = (input: BatchInput): Example[] => {
  const left = fresh(input);
  if (left.length < input.count) {
    const advice = left.length ? `use --count ${left.length} or less, or add a recording` : 'add a recording';
    throw new Error(`only ${left.length} fresh examples are left, ${input.count} asked: ${advice}`);
  }
  return left.slice(0, input.count);
};
