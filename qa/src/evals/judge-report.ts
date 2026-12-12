// Pure: the report of a judge run (T53b): what the judge said per criterion and how far it agrees with the parent.
import type { Agreement, Verdict } from './judge';
import { CRITERIA } from './rubric';
import { KAPPA_GATE } from './judge';

const pct = (a: number, b: number) => `${b ? ((a / b) * 100).toFixed(1) : '—'}% (${a}/${b})`;

type Input = { mode: string; sha: string; at: string; judge: string; spentCny: number; verdicts: readonly Verdict[]; agreement: Agreement; notes: readonly string[] };

export const judgeMarkdown = (r: Input): string => {
  const rows = [...CRITERIA.practice, ...CRITERIA.explain].map((c) => {
    const vs = r.verdicts.filter((v) => v.criterion === c.id && v.answer !== null);
    const ag = r.agreement.byCriterion[c.id];
    return `| ${c.id} | ${c.zh} | ${pct(vs.filter((v) => v.answer).length, vs.length)} | ${ag ? pct(ag.agree, ag.total) : 'no labels yet'} |`;
  });
  const a = r.agreement;
  const o = a.overall;
  return [
    `# eval judge: ${r.judge}, ${r.mode}`, '', `Commit \`${r.sha}\` · ${r.at} · spent ¥${r.spentCny.toFixed(4)}`, '',
    '| Criterion | Question | Judge says yes | Agrees with the parent |', '|---|---|---|---|', ...rows, '',
    `Overall agreement: ${pct(o.agree, o.total)}. ${a.usable ? 'Usable as a gate.' : `Not usable as a gate: ${a.blockers.join('; ')}.`}`, '',
    `- A judge that always says yes would agree ${pct(Math.round(a.alwaysYes * o.total), o.total)}.`,
    `- Kappa (agreement beyond chance): ${a.kappa === null ? '—' : a.kappa.toFixed(2)} (needs ≥ ${KAPPA_GATE}).`,
    `- Parent noes the judge also caught: ${a.noesCaught.caught} of ${a.noesCaught.total} (needs half).`, '',
    ...r.notes.map((n) => `- ${n}`), ...(r.notes.length ? [''] : []),
    '## Disagreements', '', ...r.agreement.disagreements.map((d) => `- ${d.item} ${d.criterion}: parent ${d.parent ? 'yes' : 'no'}, judge ${d.judge ? 'yes' : 'no'}${d.why ? ` (${d.why})` : ''}`), '',
  ].join('\n');
};
