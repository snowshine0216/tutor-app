// Pure: the note-pick eval's results per repeat and set, and the lines it prints. Ids and counts only, never text.
import { sumSpend } from '../../../backend/src/lab/run';
import { toBoth } from '../../../backend/src/usage/cost';
import type { Batch, Done, Loaded } from './retrieval-jobs';
import { barGaps, scoreGot, summaryLine } from './retrieval';

const usageOf = (done: readonly Done[], fx: number) => {
  const rows = done.flatMap((d) => d.rows);
  const latencies = done.flatMap((d) => d.latencies);
  const s = sumSpend(rows);
  return {
    calls: rows.length, inputTokens: s.inputTokens, outputTokens: s.outputTokens,
    averageMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
    longestMs: Math.max(0, ...latencies),
    cny: toBoth(s.cost, s.currency, fx).cny,
  };
};

const resultOf = (from: Loaded, repeat: number, done: readonly Done[], fx: number) => {
  const got = new Map(done.flatMap((d) => d.batch.cases.map((c, k) => [c.id, d.got[k]] as const)));
  const score = scoreGot(from.set.cases, from.set.cases.map((c) => got.get(c.id) ?? []));
  const unrecorded = done.flatMap((d) => d.unrecorded);
  const missing = unrecorded.length ? [`${unrecorded.length} cases not recorded: record the picks again`] : [];
  return {
    set: from.name, repeat, score, gaps: [...barGaps(score), ...missing], unrecorded,
    fellBack: done.flatMap((d) => d.fellBack), usage: usageOf(done, fx),
  };
};
export type Result = ReturnType<typeof resultOf>;

/** One result per repeat and set. A repeat the budget cut short is not scored. */
export const resultsOf = (planned: readonly Batch[], done: readonly Done[], fx: number): Result[] => {
  const groups = [...new Map(planned.map((b) => [`${b.repeat} ${b.from.name}`, b])).values()];
  return groups.flatMap(({ from, repeat }) => {
    const same = (b: Batch) => b.repeat === repeat && b.from.name === from.name;
    const mine = done.filter((d) => same(d.batch));
    return mine.length === planned.filter(same).length ? [resultOf(from, repeat, mine, fx)] : [];
  });
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export const resultLines = (r: Result): string[] => [
  `${summaryLine(`${r.set} #${r.repeat}`, r.score)}; ${r.gaps.length ? `bar not met: ${r.gaps.join('; ')}` : 'bar met'}`,
  `  ${r.usage.calls} calls, latency average ${seconds(r.usage.averageMs)}, longest ${seconds(r.usage.longestMs)}, `
    + `tokens ${r.usage.inputTokens} in / ${r.usage.outputTokens} out, ¥${r.usage.cny.toFixed(4)}`,
  ...(r.fellBack.length ? [`  fell back to the keyword search: ${r.fellBack.join(', ')}`] : []),
];
