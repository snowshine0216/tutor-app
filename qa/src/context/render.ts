// Short deterministic text for the agent. The Brief object stays the machine-readable form.
import { CHECKS } from './declarations';
import type { Brief, TargetContext } from './types';

const list = (title: string, rows: string[]) => (rows.length ? [`${title}:`, ...rows.map((r) => '  ' + r)] : []);

const renderTarget = (t: TargetContext): string[] => [
  `== ${t.path} [${t.status}]`,
  ...list('Rules', t.subFeatures.map((s) => `${s.id} (${s.journey}, ${s.source}) ${s.guide}#${s.id}`)),
  ...list('Checks', t.checks.flatMap((c) => [`${c.id} (${c.status}): ${c.summary}`, `  Must preserve: ${c.counterexample}`])),
  ...list('Criteria', t.criteria.map((c) => `${c.ref} ${c.spec}`)),
  ...list('Callers', t.callers),
  ...list('Corrections', t.corrections.map((c) => `${c.id} ${c.cite}`)),
  ...list('Controls', t.controls.map((c) => `${c.path} (${c.kind})`)),
  ...list('Run', t.commands),
];

export const renderBrief = (b: Brief): string => [
  `Context brief: ${b.targets.length} target(s); ${CHECKS.filter((c) => c.status === 'proposed').length} proposed checks are not enforced yet.`,
  ...b.targets.flatMap(renderTarget),
  ...list('Candidates (refine with a path)', b.candidates.map((c) => `${c.id} ${c.guide}#${c.id}`)),
  ...list('Gaps', b.gaps),
  ...(b.fullSuite ? ['Fallback: full suite (npm run verify)'] : []),
].join('\n');
