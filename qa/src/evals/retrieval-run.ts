// I/O edge of `npm run eval -- retrieval` (F08). The made-up set is committed and gates the run. The parent's real
// notes are in qa/evals/private/ (git-ignored): scored when present, ids and counts only, never their text.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDirName } from '../report';
import { treeStatus } from '../tree-status';
import { barGaps, scoreSet, setSchema, summaryLine } from './retrieval';
import { reserveRunDir } from './run-directory';

const evals = (path: string) => fileURLToPath(new URL('../../evals/' + path, import.meta.url));

const load = (label: string, path: string) => {
  try {
    return setSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    throw new Error(`cannot read the ${label} cases`); // parser messages quote the file
  }
};

const score = (label: string, path: string) => {
  const set = load(label, path);
  const [skill, noSkill] = [scoreSet(set, true), scoreSet(set, false)];
  return { skill, noSkill, lines: [summaryLine(label, skill), summaryLine(`${label} without skill names`, noSkill)] };
};

export const retrievalReport = (madePath = evals('retrieval/cases.json'), privatePath = evals('private/retrieval/cases.json')) => {
  const made = score('made-up', madePath);
  const real = existsSync(privatePath) ? score('private', privatePath) : undefined;
  const gaps = barGaps(made.skill);
  return {
    passed: gaps.length === 0,
    made: { skill: made.skill, noSkill: made.noSkill },
    private: real ? { skill: real.skill, noSkill: real.noSkill } : 'skipped' as const,
    lines: [...made.lines, ...(real?.lines ?? ['private: skipped (no private cases file)']), ...gaps.map((g) => `FAIL made-up: ${g}`)],
  };
};

export const runRetrieval = () => {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const root = git('rev-parse', '--show-toplevel');
  const sha = git('rev-parse', 'HEAD');
  const { lines, ...result } = retrievalReport();
  const dir = reserveRunDir(join(root, 'qa/runs'), runDirName(new Date().toISOString(), sha) + '-eval-retrieval');
  const file = { suite: 'retrieval', mode: 'scripted', sha, dirty: treeStatus().trim() !== '', spentCny: 0, ...result };
  writeFileSync(join(dir, 'eval.json'), JSON.stringify(file, null, 2) + '\n');
  console.log([...lines, `results: ${dir}`].join('\n'));
  if (!result.passed) process.exitCode = 1;
};
