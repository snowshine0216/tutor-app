import { readFileSync } from 'node:fs';
import { gradeBinding, gradeGit, loadPublishedGrades, localGradeContext, resolvePublishedIdentities } from '../grade-files';
import { verifyGrade } from '../grade';
import { requirePublications } from '../publication';

const root = process.cwd();
const git = (...args: string[]) => gradeGit(root, ...args);
const head = git('rev-parse', 'HEAD');
const input = readFileSync(0, 'utf8');
const messages = git('log', '--format=%s', 'origin/main..HEAD').split('\n');
const tasks = requirePublications(input, head, messages);
const publicKeyPem = (process.env.TUTOR_GRADE_PUBLIC_PEM ?? '').trim();
if (tasks.length && !publicKeyPem) throw new Error('UNPROVEN: missing TUTOR_GRADE_PUBLIC_PEM');
const { candidate, envelopes } = loadPublishedGrades(root, tasks, process.env.TUTOR_SIGNED_GRADES);
for (const task of tasks) {
  const envelope = envelopes[task];
  if (!envelope) throw new Error(`UNPROVEN: ${task}: missing signed grade qa/verdicts/${task}.json`);
  const { reviewerId, builderId } = resolvePublishedIdentities(envelope, process.env.TUTOR_REVIEWER_ID, process.env.TUTOR_BUILDER_ID);
  const binding = gradeBinding(root, task, builderId, 'origin/main', candidate);
  const context = localGradeContext(root, binding);
  const result = verifyGrade(envelope, context, { publicKeyPem, reviewerId });
  if (!result.ok) throw new Error(`UNPROVEN: ${task}: ${result.errors.join(', ')}`);
}
