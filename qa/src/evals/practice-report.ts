// Pure: the summary and report of a practice eval run (T53): per kind × model, how many runs were clean and how often
// each deterministic check found something. Report only: no baseline gates practice yet.
export type CheckedRun = {
  id: string; kind: 'practice' | 'explain'; model: string; effort: string;
  findings: { check: string; detail: string }[]; latencyMs?: number; cost?: number; currency?: string; error?: string;
};
export type Summary = { kind: CheckedRun['kind']; model: string; effort: string; runs: number; clean: number; byCheck: Record<string, number> };

const keyOf = (r: CheckedRun) => `${r.kind}\u0000${r.model}\u0000${r.effort}`;
const tally = (checks: readonly string[]) => checks.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c]: (acc[c] ?? 0) + 1 }), {});

export const summarize = (runs: readonly CheckedRun[]): Summary[] =>
  [...Map.groupBy(runs, keyOf).values()].map((rs) => ({
    kind: rs[0].kind, model: rs[0].model, effort: rs[0].effort, runs: rs.length,
    clean: rs.filter((r) => r.findings.length === 0 && !r.error).length,
    byCheck: tally(rs.flatMap((r) => r.findings.map((f) => f.check))),
  }));

type ReportInput = { set: string; mode: string; sha: string; at: string; spentCny: number; runs: readonly CheckedRun[]; notes: readonly string[] };

const pct = (a: number, b: number) => `${b ? ((a / b) * 100).toFixed(1) : '0.0'}% (${a}/${b})`;
const checksCell = (by: Record<string, number>) => Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(', ') || '—';

const findingLines = (runs: readonly CheckedRun[]) => runs.filter((r) => r.findings.length || r.error).flatMap((r) => [
  ...(r.error ? [`- ${r.id}: error: ${r.error}`] : []),
  ...r.findings.map((f) => `- ${r.id}: ${f.detail}`),
]);

export const practiceMarkdown = (r: ReportInput): string => [
  `# eval practice: ${r.set} set, ${r.mode}`, '',
  `Commit \`${r.sha}\` · ${r.at} · spent ¥${r.spentCny.toFixed(4)}`, '',
  '| Kind | Model | Effort | Runs | Clean | Findings |', '|---|---|---|---|---|---|',
  ...summarize(r.runs).map((s) => `| ${s.kind} | ${s.model} | ${s.effort} | ${s.runs} | ${pct(s.clean, s.runs)} | ${checksCell(s.byCheck)} |`), '',
  ...(r.notes.length ? [...r.notes.map((n) => `- ${n}`), ''] : []),
  '## Findings', '',
  // P3 review #14: her own questions and answers never reach a report that could be pasted into an evidence log.
  ...(r.set === 'real' ? ['(the real set\'s findings quote her homework: they stay in eval.json in this run\'s folder, git-ignored)'] : findingLines(r.runs)), '',
].join('\n');
