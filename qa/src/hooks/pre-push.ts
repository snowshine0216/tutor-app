import { readFileSync } from 'node:fs';
import { gradeBinding, gradeGit, localGradeContext } from '../grade-files';
import { verifyGrade } from '../grade';
import { requirePublications } from '../publication';

const root = process.cwd();
const git = (...args: string[]) => gradeGit(root, ...args);
const head = git('rev-parse', 'HEAD');
const input = readFileSync(0, 'utf8');
const messages = git('log', '--format=%s', 'origin/main..HEAD').split('\n');
const tasks = requirePublications(input, head, messages);
const trust = {
  publicKeyPem: process.env.TUTOR_GRADE_PUBLIC_PEM ?? '',
  reviewerId: process.env.TUTOR_REVIEWER_ID ?? '',
};
for (const task of tasks) {
  const binding = gradeBinding(root, task, process.env.TUTOR_BUILDER_ID ?? '');
  const context = localGradeContext(root, binding);
  const result = verifyGrade(JSON.parse(process.env.TUTOR_SIGNED_GRADES ?? '{}')[task], context, trust);
  if (!result.ok) throw new Error(task + ': ' + result.errors.join(', '));
}
