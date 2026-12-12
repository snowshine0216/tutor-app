// T58 is descriptive. These measurements never sign off a task or change the verification gate.
import { tasksIn } from './merge';
import { section } from './review-codex';
import { taskCommits, type CommitInfo } from './task-window';

export type Attempt = { sha: string; startedAt: string; ok: boolean };
type Report = Attempt & { dirty: boolean };
type First = Readonly<Record<string, Attempt>>;
type Counts = Readonly<Record<string, number>>;

// Keep only the earliest observation, including a failure followed by a pass at the very same revision.
// Shared tasks can have the same first run. QD13 assigns unnamed follow-ups to the preceding task.
export const collectFirstRuns = (tasks: readonly string[], commits: readonly CommitInfo[], reports: readonly Report[], saved: First): First => {
  const clean = reports.filter((r) => r.dirty === false && typeof r.ok === 'boolean' && Number.isFinite(Date.parse(r.startedAt)))
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return Object.fromEntries(tasks.flatMap((task) => {
    const own = new Set(taskCommits(commits, task));
    const local = clean.find((r) => own.has(r.sha));
    const prior = saved[task];
    if (!local && !prior) return [];
    const usePrior = prior && (!local || Date.parse(prior.startedAt) <= Date.parse(local.startedAt));
    const { sha, startedAt, ok } = usePrior ? prior : local!;
    return [[task, { sha, startedAt, ok }]];
  }));
};

// Each reviewer contributes one observation per numbered finding, even when another reviewer agrees.
export const findingOwners = (text: string, task: string, owners?: readonly string[]): string[] => {
  const body = section(text, 'Findings') ?? '';
  const numbers = [...body.matchAll(/^\|\s*(\d+)\s*\|/gm)].map((m) => Number(m[1]));
  if (!numbers.length && !/^None\.?$/im.test(body)) throw new Error(`${task}: no readable Findings section`);
  if (numbers.some((n, i) => n !== i + 1) || (owners && owners.length !== numbers.length)) {
    throw new Error(`${task}: review numbering or attribution does not match the report`);
  }
  return numbers.map((_, i) => owners?.[i] ?? task);
};

const escapeTasks = (message: string): string[] => {
  const [subject, ...body] = message.split('\n');
  // Tags can lead the subject, follow its task list, or start a line in the body.
  const lead = subject.replace(/^(?!escape:)[a-z]+(?:\([^)]*\))?!?:\s*(?:T\d+[a-z]?[\s,/:]+)+(?=escape:)/i, '');
  const tags = [lead, ...body].map((line) => line.trim().replace(/^escape:/i, 'escape:')).filter((s) => s.startsWith('escape:'));
  if (!tags.length) return [];
  const explicit = tasksIn(tags);
  return explicit.length ? explicit : tasksIn([subject]);
};

export const escapeCounts = (messages: readonly string[]): Counts =>
  messages.flatMap(escapeTasks).reduce<Record<string, number>>((counts, task) =>
    ({ ...counts, [task]: (counts[task] ?? 0) + 1 }), {});

type Input = {
  tasks: readonly string[]; first: First; findings: readonly string[]; escapes: Counts;
  titles?: Readonly<Record<string, string>>; notes?: readonly string[];
};

const total = (values: readonly number[]) => values.reduce((sum, n) => sum + n, 0);

export const renderScorecard = ({ tasks, first, findings, escapes, titles, notes = [] }: Input): string => {
  const measured = tasks.filter((id) => first[id]);
  const passed = measured.filter((id) => first[id].ok).length;
  const rate = measured.length ? ` (${(100 * passed / measured.length).toFixed(1)}%)` : '';
  const rows = tasks.map((id) => {
    const run = first[id];
    const title = titles?.[id]?.replaceAll('|', '\\|');
    const link = `[${id}](../../qa/evidence/${id}.yaml)`;
    const result = !run ? 'Unknown' : run.ok ? 'Pass' : 'Fail';
    const sha = run ? '`' + run.sha.slice(0, 7) + '`' : '—';
    return `| ${link}${title ? ' ' + title : ''} | ${result} | ${sha} | ${findings.filter((x) => x === id).length} | ${escapes[id] ?? 0} |`;
  });
  return [
    '# Coding agent scorecard', '',
    `**${passed} of ${measured.length} tasks passed on the first recorded verify${rate}.** ${tasks.length - measured.length} unknown.`,
    `${findings.length} reviewer findings and ${total(tasks.map((id) => escapes[id] ?? 0))} tagged escapes across ${tasks.length} tasks with evidence.`, '',
    '| Task | First verify | Revision | Findings | Escapes |', '|---|---|---|---:|---:|', ...rows, '',
    '## Reading the results', '',
    '- The [first recorded run](../../qa/evidence/scorecard/first-runs.json) follows task ownership in Git, including unnamed follow-ups. A later retry cannot erase a failure. Missing data stays unknown.',
    '- Each numbered observation counts once per reviewer, including rejected findings. [Attribution](../../qa/evidence/scorecard/history.yaml) assigns each observation to one primary task. Zero means no attributed findings. Review coverage varies.',
    '- Escapes count commits tagged `escape:` per affected task. Zero means no recorded tag. Untagged bugs may exist.',
    ...notes, '',
    'Regenerate with `npm run scorecard`. See the [QA guide](../../qa/README.md#agent-scorecard) for collection and tagging.', '',
  ].join('\n');
};
