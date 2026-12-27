// Check committed grade-only verdicts (qa/verdicts/<task>.json) or explicit TUTOR_SIGNED_GRADES (name kept) as
// unsigned reviewer statements bound to the candidate.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authenticateGrade } from './grade';
import { gradeBinding, gradeGit, loadPublishedGrades, resolvePublishedBuilder } from './grade-files';
import { classifyGit } from './blast/git';
import { ciBase } from './blast/plan';
import { tasksIn } from './merge';
import { parentReviewedFromGit } from './parent-review';

export const runHostedGrade = (root: string, base: string, classify = classifyGit) => {
  if (parentReviewedFromGit(root, base).length === 0 && classify(root, { base }).level === 'Small') {
    console.log('not needed: small');
    return;
  }
  authenticateTasks(root, base);
};

const main = () => runHostedGrade(process.cwd(), ciBase());

const authenticateTasks = (root: string, base: string) => {
  const messages = gradeGit(root, 'log', '--format=%s', `${base}..HEAD`).split('\n');
  const tasks = tasksIn(messages);
  if (!tasks.length) throw new Error('UNPROVEN: no registered Tutor task in the PR');
  const { candidate, envelopes } = loadPublishedGrades(root, tasks, process.env.TUTOR_SIGNED_GRADES);
  for (const task of tasks) {
    const envelope = envelopes[task];
    if (!envelope) throw new Error(`UNPROVEN: ${task}: missing grade qa/verdicts/${task}.json`);
    const builderId = resolvePublishedBuilder(envelope, process.env.TUTOR_BUILDER_ID);
    const binding = gradeBinding(root, task, builderId, base, candidate);
    const result = authenticateGrade(envelope, binding);
    if (!result.ok) throw new Error(`UNPROVEN: ${task}: ${result.errors.join(', ')}`);
    console.log('Authenticated', task, binding.candidate);
  }
};
const isMain = !!process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try { main(); } catch (error) {
    console.error(error instanceof Error ? error.message : 'UNPROVEN: hosted grade authentication failed');
    process.exitCode = 1;
  }
}
