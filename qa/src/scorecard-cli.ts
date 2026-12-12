// I/O boundary. Regeneration and --check use the portable record. Only --collect consults ignored verify reports.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import type { EvidenceFile } from './evidence';
import { taskBlock } from './review-codex';
import { collectFirstRuns, escapeCounts, findingOwners, renderScorecard, type Attempt } from './scorecard';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const root = git('rev-parse', '--show-toplevel').trim();
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const optional = (file: string) => existsSync(join(root, file)) ? read(file) : '';
const save = (file: string, text: string) => {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const archive = 'qa/evidence/scorecard/first-runs.json';
const output = 'docs/qa/scorecard.md';
type History = {
  checkpoints?: Record<string, string[]>;
  owners?: Record<string, string[]>;
  earlyFailures?: Record<string, Attempt>;
  notes?: string[];
};

const reports = () => {
  const dir = join(root, 'qa/runs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || !/^\d{8}-\d{6}-[a-f0-9]{7}$/.test(entry.name)) return [];
    const text = optional(`qa/runs/${entry.name}/report.json`);
    return text ? [JSON.parse(text)] : [];
  });
};

const loadEvidence = (name: string): EvidenceFile => {
  const doc = parse(read(`qa/evidence/${name}`)) as EvidenceFile;
  if (doc.task + '.yaml' !== name) throw new Error(`Task mismatch in ${name}`);
  return doc;
};

const reviewFindings = (files: EvidenceFile[], history: History) => {
  const refs = new Map<string, string>();
  for (const { task, acs } of files) {
    for (const ref of acs.filter((ac) => ac.kind === 'review').flatMap((ac) => ac.evidence)) {
      const path = /^review:\s*(qa\/reviews\/[\w.-]+\.md)$/.exec(ref)?.[1];
      if (path && !refs.has(path)) refs.set(path, task);
    }
  }
  for (const name of Object.keys(history.owners ?? {})) {
    if (!refs.has(name)) throw new Error(`No review evidence for ${name}`);
  }
  const numbered = [...refs].flatMap(([path, task]) => findingOwners(read(path), task, history.owners?.[path]));
  return [...Object.values(history.checkpoints ?? {}).flat(), ...numbered];
};

const branchLog = () => git('log', '--reverse', '--format=%H%x00%B%x00').trimEnd().split('\0\n')
  .filter(Boolean).map((entry) => {
    const [sha, message] = entry.split('\0');
    return { sha, message };
  });

const checkedArchive = (runs: Record<string, Attempt>) => {
  for (const [task, run] of Object.entries(runs)) {
    if (!/^[a-f0-9]{40}$/.test(run.sha) || typeof run.ok !== 'boolean' || !Number.isFinite(Date.parse(run.startedAt))) {
      throw new Error(`Invalid first verification for ${task}`);
    }
  }
  return runs;
};

const build = (collect: boolean) => {
  const files = readdirSync(join(root, 'qa/evidence')).filter((f) => /^T\d+[a-z]?\.yaml$/.test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(loadEvidence);
  const tasks = files.map((file) => file.task);
  const history = (parse(optional('qa/evidence/scorecard/history.yaml')) ?? {}) as History;
  const saved = checkedArchive(JSON.parse(optional(archive) || '{}'));
  const commits = branchLog();
  const findings = reviewFindings(files, history);
  const escapes = escapeCounts(commits.map((c) => c.message));
  const unknown = [...findings, ...Object.keys(escapes), ...Object.keys(history.earlyFailures ?? {})].find((id) => !tasks.includes(id));
  if (unknown) throw new Error(`No evidence file for ${unknown}`);
  const first = collectFirstRuns(tasks, commits, collect ? reports() : [], saved);
  const todo = read('tasks/todo-qa.md');
  const titles = Object.fromEntries(tasks.map((id) => [id, taskBlock(todo, id)?.match(/\*\*T\d+[a-z]? (.*?)\*\*/)?.[1] ?? '']));
  const early = checkedArchive(history.earlyFailures ?? {});
  for (const [task, run] of Object.entries(early)) {
    if (run.ok || (first[task] && Date.parse(run.startedAt) >= Date.parse(first[task].startedAt))) {
      throw new Error(`Expected an earlier documented failure for ${task}`);
    }
  }
  const card = renderScorecard({ tasks, titles, first: { ...first, ...early }, findings, escapes, notes: history.notes });
  return { card, first, tasks, findings };
};

const main = (args: string[]) => {
  const [mode] = args;
  if (args.length > 1 || (mode && !['--collect', '--check'].includes(mode))) {
    console.error('usage: npm run scorecard -- [--collect | --check]');
    return 2;
  }
  const { card, first, tasks, findings } = build(mode === '--collect');
  if (mode === '--check' && optional(output) !== card) {
    console.error(`${output} is stale. Run npm run scorecard.`);
    return 1;
  }
  if (mode === '--collect') save(archive, JSON.stringify(first, null, 2) + '\n');
  if (mode !== '--check') save(output, card);
  console.log(`${output} ${mode === '--check' ? 'matches' : 'generated from'} ${tasks.length} tasks and ${findings.length} review observations.`);
  return 0;
};

process.exitCode = main(process.argv.slice(2));
