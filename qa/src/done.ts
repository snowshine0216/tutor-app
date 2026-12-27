// I/O edge of `npm run verify:done -- T41`: judge one task (qa/src/task-verdict.ts) and print the verdict.
import { spawnSync } from 'node:child_process';
import { confirmSmall } from './blast/small-proof';
import { taskVerdict } from './task-verdict';

const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim();
if (confirmSmall(root)) {
  console.log('Small verification passed; task evidence is not needed');
  process.exit(0);
}
const task = process.argv[2];
if (!/^T\d+[a-z]?$/.test(task ?? '')) { console.error('usage: npm run verify:done -- T<n>'); process.exit(2); }
const t = taskVerdict(root, task);
if (!t) { console.error(`no evidence file: qa/evidence/${task}.yaml`); process.exit(1); }
const { file, verdict: v, report, reportFile, tests, since } = t;

console.log(`# ${task}: ${!v.ok ? 'NOT PROVEN' : v.forParent.length ? 'MACHINE CHECKS PASSED / OWNER REVIEW PENDING' : 'PROVEN'}\n\n| AC | Kind | Evidence |\n|---|---|---|`);
file.acs.forEach((ac) => console.log(`| ${ac.id} ${ac.text} | ${ac.kind} | ${ac.kind === 'human' && ac.evidence.length === 0 ? 'for the parent' : ac.evidence.join('<br>')} |`));
if (v.problems.length) console.log(`\nProblems:\n${v.problems.map((p) => `- ${p}`).join('\n')}`);
if (v.signed.length) console.log(`\nSigned off by the parent:\n${v.signed.map((p) => `- ${p}`).join('\n')}`);
if (v.forParent.length) console.log(`\nStill for the parent:\n${v.forParent.map((p) => `- ${p}`).join('\n')}`);
if (report) console.log(`\nVerify report: ${reportFile} (commit ${report.sha.slice(0, 7)}, ${tests?.length ?? 0} tests, task diff since ${since.slice(0, 8)})`);
process.exit(v.ok ? 0 : 1);
