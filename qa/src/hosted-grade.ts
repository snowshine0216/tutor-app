// Authenticate committed grade-only verdicts (qa/verdicts/<task>.json) or explicit TUTOR_SIGNED_GRADES against
// externally configured TUTOR_GRADE_PUBLIC_PEM. Neither CI nor the branch receives a signing key.
import { authenticateGrade } from './grade';
import { gradeBinding, gradeGit, loadPublishedGrades, resolvePublishedIdentities } from './grade-files';
import { tasksIn } from './merge';

const main = () => {
  const base = process.env.TUTOR_BASE_SHA ?? '';
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error('UNPROVEN: missing PR base SHA');
  const publicKeyPem = (process.env.TUTOR_GRADE_PUBLIC_PEM ?? '').trim();
  if (!publicKeyPem) throw new Error('UNPROVEN: missing TUTOR_GRADE_PUBLIC_PEM repository variable');
  const root = process.cwd();
  const messages = gradeGit(root, 'log', '--format=%s', `${base}..HEAD`).split('\n');
  const tasks = tasksIn(messages);
  if (!tasks.length) throw new Error('UNPROVEN: no registered Tutor task in the PR');
  const { candidate, envelopes } = loadPublishedGrades(root, tasks, process.env.TUTOR_SIGNED_GRADES);
  for (const task of tasks) {
    const envelope = envelopes[task];
    if (!envelope) throw new Error(`UNPROVEN: ${task}: missing signed grade qa/verdicts/${task}.json`);
    const { reviewerId, builderId } = resolvePublishedIdentities(envelope, process.env.TUTOR_REVIEWER_ID, process.env.TUTOR_BUILDER_ID);
    const binding = gradeBinding(root, task, builderId, base, candidate);
    const result = authenticateGrade(envelope, binding, { publicKeyPem, reviewerId });
    if (!result.ok) throw new Error(`UNPROVEN: ${task}: ${result.errors.join(', ')}`);
    console.log('Authenticated', task, binding.candidate);
  }
};
try { main(); } catch (error) {
  console.error(error instanceof Error ? error.message : 'UNPROVEN: hosted grade authentication failed');
  process.exitCode = 1;
}
