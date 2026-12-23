// Pure: the note-pick eval's results per repeat and set, and the lines it prints. Ids and counts only, never text.
import { sumSpend } from '../../../backend/src/lab/run';
import { toBoth } from '../../../backend/src/usage/cost';
import { asksModel, type Done, type Loaded, type Question } from './retrieval-jobs';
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

// The note ids the recorded reply names, read from the reply itself and not through the app's parser or lookup,
// so a change in either shows. An id with no note stays in the list as "#id".
const repliedNotes = ({ record, question: { from } }: Done): string[] | undefined => {
  const call = record?.calls.at(-1);
  try {
    const ids: unknown[] = JSON.parse(call && 'text' in call ? call.text : '').items[0].notes;
    return ids.map((id) => from.set.notes[Number(id) - 1]?.id ?? `#${String(id)}`);
  } catch {
    return undefined;
  }
};
const differs = (d: Done) => Boolean(d.record) && !d.fellBack && JSON.stringify(d.got) !== JSON.stringify(repliedNotes(d));

const resultOf = (from: Loaded, repeat: number, done: readonly Done[], fx: number) => {
  const got = new Map(done.map((d) => [d.question.asked.id, d.got]));
  const score = scoreGot(from.set.cases, from.set.cases.map((c) => got.get(c.id) ?? []));
  const unrecorded = done.filter((d) => d.unrecorded).map((d) => d.question.asked.id);
  const missing = unrecorded.length ? [`${unrecorded.length} cases not recorded: record the picks again`] : [];
  return {
    set: from.name, repeat, score, rows: done.map((d) => ({ case: d.question.asked.id, got: d.got })), gaps: [...barGaps(score), ...missing], unrecorded,
    fellBack: done.filter((d) => d.fellBack).map((d) => d.question.asked.id), usage: usageOf(done, fx),
    unasked: done.filter((d) => asksModel(d.question) && !d.record && !d.unrecorded).map((d) => d.question.asked.id),
    differs: done.filter(differs).map((d) => d.question.asked.id),
    prompts: Object.fromEntries(done.flatMap((d) => (d.record?.prompt ? [[d.question.asked.id, d.record.prompt]] : []))),
  };
};
export type Result = ReturnType<typeof resultOf>;

/** One result per repeat and set. A repeat the budget cut short is not scored. */
export const resultsOf = (planned: readonly Question[], done: readonly Done[], fx: number): Result[] => {
  const groups = [...new Map(planned.map((q) => [`${q.repeat} ${q.from.name}`, q])).values()];
  return groups.flatMap(({ from, repeat }) => {
    const same = (q: Question) => q.repeat === repeat && q.from.name === from.name;
    const mine = done.filter((d) => same(d.question));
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
