import { parse } from 'yaml';
import type { Ac } from './evidence';

export const REGISTRY = 'tasks/acceptance.yaml';
export const acceptedFor = (source: string, task: string): readonly string[] => {
  const rows = parse(source)?.[task];
  if (!Array.isArray(rows) || !rows.length || !rows.every(row =>
    typeof row === 'string' && /^[A-Za-z0-9_.-]+:(unit|api|ui|eval|review|human)$/.test(row))) {
    throw new Error('Missing or invalid acceptance contract for ' + task);
  }
  const ids = rows.map(row => row.split(':')[0]);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate accepted criterion in ' + task);
  return rows;
};

export const criterionProblems = (accepted: readonly string[], submitted: readonly Pick<Ac, 'id' | 'kind'>[]) => {
  if (!accepted?.length) return ['Missing independent task acceptance criteria'];
  const ids = new Set(submitted.map(row => row.id));
  const supplied = new Set(submitted.map(row => row.id + ':' + row.kind));
  return [
    ...(ids.size === submitted.length ? [] : ['Duplicate submitted criterion']),
    ...accepted.filter(key => !supplied.has(key)).map(key => 'Missing required criterion ' + key),
    ...[...supplied].filter(key => !accepted.includes(key)).map(key => 'Unexpected criterion ' + key),
  ];
};

// One definition drives local judgment, grade binding, policy hashing and merge readiness.
export const isPolicyInput = (path: string) =>
  (path.startsWith('qa/') && !path.startsWith('qa/evidence/') && !path.startsWith('qa/runs/') && !path.startsWith('qa/verdicts/')) ||
  ['.github/', '.githooks/', '.claude/skills/verify-tutor/', '.agents/skills/verify-tutor', '.trust-loop/', 'features/'].some(p => path.startsWith(p)) ||
  [REGISTRY, '.claude/settings.json', 'docs/qa/corrections.md', 'docs/SPEC-qa.md', 'docs/SPEC-agent-trust-loop.md'].includes(path) ||
  /(^|\/)(package(-lock)?\.json|tsconfig[^/]*\.json|stryker\.config\.[^/]+|vitest\.config\.[^/]+|CLAUDE\.md|AGENTS\.md)$/.test(path);
