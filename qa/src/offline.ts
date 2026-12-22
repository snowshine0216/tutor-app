import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { OFFLINE, replayInput, evalGaps, type Suite } from './proof-coverage';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const dir = process.env.QA_E2E_OUT;
if (!dir) throw new Error('Run through npm run verify');
for (const suite of Object.keys(OFFLINE) as Suite[]) {
  const output = execFileSync('npm', ['run', '-s', 'eval', '--', suite, ...OFFLINE[suite]], {
    cwd: root, encoding: 'utf8', env: { ...process.env, INIT_CWD: root, ALLOW_SPEND: '0' },
  });
  const path = output.match(/^results: (.+)$/m)?.[1] ?? output.match(/^\s*dir: '(.+)'/m)?.[1];
  if (!path || !resolve(path).startsWith(join(root, 'qa', 'runs') + sep)) throw new Error('Missing ' + suite + ' report');
  const data = readFileSync(join(path, 'eval.json'), 'utf8');
  const result = JSON.parse(data);
  const input = replayInput(suite);
  const expected = input ? JSON.parse(readFileSync(join(root, input), 'utf8')) : undefined;
  const problems = evalGaps(suite, sha, result, expected);
  if (problems.length) throw new Error(problems.join('\n'));
  writeFileSync(join(dir, '..', suite + '.json'), data);
  console.log(suite, result.mode, result.runs?.length ?? 'scripted assertions passed', '¥0');
}
