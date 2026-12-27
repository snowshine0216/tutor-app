import { readFileSync } from 'node:fs';
import { gradeBinding, gradeGit, loadPublishedGrades, localGradeContext, resolvePublishedBuilder } from '../grade-files';
import { verifyGrade } from '../grade';
import { confirmSmall } from '../blast/small-proof';
import { requirePublications } from '../publication';

const root = process.cwd();
const git = (...args: string[]) => gradeGit(root, ...args);
const head = git('rev-parse', 'HEAD');
const input = readFileSync(0, 'utf8');
const messages = git('log', '--format=%s', 'refs/remotes/origin/main..HEAD').split('\n');
const tasks = requirePublications(input, head, messages, !input.trim() || !confirmSmall(root));
if (!tasks.length) process.exit(0);
const { candidate, envelopes } = loadPublishedGrades(root, tasks, process.env.TUTOR_SIGNED_GRADES);
for (const task of tasks) {
  const envelope = envelopes[task];
  if (!envelope) throw new Error(`UNPROVEN: ${task}: missing grade qa/verdicts/${task}.json`);
  const builderId = resolvePublishedBuilder(envelope, process.env.TUTOR_BUILDER_ID);
  const binding = gradeBinding(root, task, builderId, 'refs/remotes/origin/main', candidate);
  const context = localGradeContext(root, binding);
  const result = verifyGrade(envelope, context);
  if (!result.ok) throw new Error(`UNPROVEN: ${task}: ${result.errors.join(', ')}`);
}
