// Offline gate: no reviewer invocation, paid call, commit or network.
import { readFileSync } from 'node:fs';
import { authenticateGrade, verifyGrade } from './grade';
import { gradeBinding, gradeGit, localGradeContext } from './grade-files';
import { confirmSmall } from './blast/small-proof';
import { treeStatus } from './tree-status';

const parseArgs = (args: string[]) => {
  const [task, ...flags] = args;
  if (task !== undefined && !/^T\d+[a-z]?$/.test(task)) throw new Error('usage: npm run gate -- T<n> [--request | --grade FILE] [--hosted]');
  const hosted = flags.includes('--hosted');
  const request = flags.includes('--request');
  const gradeIndex = flags.indexOf('--grade');
  const gradeFile = gradeIndex >= 0 ? flags[gradeIndex + 1] : undefined;
  const known = flags.filter((_flag, i) => i !== gradeIndex + 1 || gradeIndex < 0);
  const valid = known.every(f => ['--hosted', '--request', '--grade'].includes(f)) && new Set(known).size === known.length;
  if (!valid || (request && (hosted || gradeIndex >= 0))) throw new Error('choose --request or --grade FILE; --hosted requires a grade file');
  return { task, hosted, request, gradeFile };
};

const readGrade = (root: string, args: ReturnType<typeof parseArgs>) => {
  const { task, hosted, request, gradeFile } = args;
  if (!task || (!request && !gradeFile)) throw new Error('choose a task and --request or --grade FILE');
  if (treeStatus(root).trim()) throw new Error('UNPROVEN: commit changes before grading');
  const builderId = process.env.TUTOR_BUILDER_ID ?? '';
  if (!builderId.trim()) throw new Error('missing TUTOR_BUILDER_ID');
  const binding = gradeBinding(root, task, builderId);
  const context = hosted ? undefined : localGradeContext(root, binding);
  if (request) {
    console.log(JSON.stringify({ status: 'UNPROVEN', context, instruction: 'Fresh trusted reviewer must inspect requirements, artifacts and a counterexample, then write a schema-1 statement outside the candidate checkout.' }, null, 2));
    return 1;
  }
  const envelope: unknown = JSON.parse(readFileSync(gradeFile!, 'utf8'));
  const result = hosted ? authenticateGrade(envelope, binding) : verifyGrade(envelope, context!);
  console.log(JSON.stringify({ status: result.ok ? (hosted ? 'AUTHENTICATED' : 'PASS') : 'UNPROVEN', scope: hosted ? 'independent reviewer statement; fresh CI verification required separately' : 'local independent readiness', ...result }, null, 2));
  return result.ok ? 0 : 1;
};

const main = (): number => {
  const args = parseArgs(process.argv.slice(2));
  const root = gradeGit(process.cwd(), 'rev-parse', '--show-toplevel');
  if (confirmSmall(root, args.hosted)) {
    console.log('not needed: small');
    return 0;
  }
  return readGrade(root, args);
};
try { process.exitCode = main(); } catch (error) {
  console.error(`UNPROVEN: ${error instanceof Error ? error.message : 'invalid grade input'}`);
  process.exitCode = 1;
}
