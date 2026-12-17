// Offline gate: no reviewer invocation, paid call, signing key, commit or network.
import { readFileSync } from 'node:fs';
import { authenticateGrade, verifyGrade } from './grade';
import { gradeBinding, gradeGit, localGradeContext } from './grade-files';

const main = (): number => {
  const [task, ...flags] = process.argv.slice(2);
  if (!/^T\d+[a-z]?$/.test(task ?? '')) throw new Error('usage: npm run gate -- T<n> [--request | --grade FILE] [--hosted]');
  const hosted = flags.includes('--hosted');
  const request = flags.includes('--request');
  const gradeIndex = flags.indexOf('--grade');
  const gradeFile = gradeIndex >= 0 ? flags[gradeIndex + 1] : undefined;
  const known = flags.filter((_flag, i) => i !== gradeIndex + 1 || gradeIndex < 0);
  if (known.some((f) => !['--hosted', '--request', '--grade'].includes(f)) || new Set(known).size !== known.length || (request && (hosted || gradeIndex >= 0)) || (!request && !gradeFile)) throw new Error('choose --request or --grade FILE; --hosted requires a signed grade');
  const root = gradeGit(process.cwd(), 'rev-parse', '--show-toplevel');
  if (gradeGit(root, 'status', '--porcelain')) throw new Error('UNPROVEN: commit changes before grading');
  const builderId = process.env.TUTOR_BUILDER_ID ?? '';
  if (!builderId.trim()) throw new Error('missing TUTOR_BUILDER_ID');
  const binding = gradeBinding(root, task!, builderId);
  const context = hosted ? undefined : localGradeContext(root, binding);
  if (request) {
    console.log(JSON.stringify({ status: 'UNPROVEN', context, instruction: 'Fresh trusted reviewer must inspect requirements, artifacts and a counterexample, then sign a schema-1 statement outside the candidate checkout.' }, null, 2));
    return 1;
  }
  const envelope: unknown = JSON.parse(readFileSync(gradeFile!, 'utf8'));
  const trust = { publicKeyPem: process.env.TUTOR_GRADE_PUBLIC_PEM ?? '', reviewerId: process.env.TUTOR_REVIEWER_ID ?? '' };
  const result = hosted ? authenticateGrade(envelope, binding, trust) : verifyGrade(envelope, context!, trust);
  console.log(JSON.stringify({ status: result.ok ? (hosted ? 'AUTHENTICATED' : 'PASS') : 'UNPROVEN', scope: hosted ? 'signed independent grade; fresh CI verification required separately' : 'local independent readiness', ...result }, null, 2));
  return result.ok ? 0 : 1;
};
try { process.exitCode = main(); } catch (error) {
  console.error(`UNPROVEN: ${error instanceof Error ? error.message : 'invalid grade input'}`);
  process.exitCode = 1;
}
