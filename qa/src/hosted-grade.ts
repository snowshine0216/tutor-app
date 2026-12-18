// The publisher supplies public attestations. Neither CI nor the branch receives a signing key.
import { authenticateGrade } from './grade';
import { gradeBinding, gradeGit } from './grade-files';
import { tasksIn } from './merge';

const base = process.env.TUTOR_BASE_SHA ?? '';
if (!/^[a-f0-9]{40}$/.test(base)) throw new Error('Missing PR base');
const root = process.cwd();
const messages = gradeGit(root, 'log', '--format=%s', base + '..HEAD').split('\n');
const tasks = tasksIn(messages);
if (!tasks.length) throw new Error('No registered Tutor task in the PR');
const envelopes = JSON.parse(process.env.TUTOR_SIGNED_GRADES ?? '{}');
const trust = {
  publicKeyPem: process.env.TUTOR_GRADE_PUBLIC_PEM ?? '',
  reviewerId: process.env.TUTOR_REVIEWER_ID ?? '',
};
for (const task of tasks) {
  const binding = gradeBinding(root, task, process.env.TUTOR_BUILDER_ID ?? '', base);
  const result = authenticateGrade(envelopes[task], binding, trust);
  if (!result.ok) throw new Error(task + ': ' + result.errors.join(', '));
  console.log('Authenticated', task, binding.candidate);
}
