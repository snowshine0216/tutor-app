import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mainCommits, nightlyPlan, failureSummary } from './night.ts';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();

const fallback = () => {
  const introduced = git('log', '--no-patch', '--first-parent', '--diff-merges=first-parent', '--diff-filter=A', '-1', '--format=%H',
    '--', '.github/workflows/verify-nightly.yml');
  if (!introduced) throw new Error('Cannot establish activation commit for nightly verification');
  return git('rev-parse', introduced + '^1');
};

const summaryBetween = (last: string, head: string) => {
  if (!/^[a-f0-9]{40}$/.test(last) || !git('rev-list', '--first-parent', head).split('\n').includes(last)) {
    throw new Error('Last known good run is outside main first-parent history');
  }
  const commits = mainCommits(git('log', '--first-parent', '--reverse', '--format=%H%x00%P%x00%s', `${last}..${head}`));
  const plan = nightlyPlan(commits);
  return { plan, text: failureSummary(plan) + '\n' };
};

const preflight = (lastGood: string, summary: string) => {
  const head = git('rev-parse', 'HEAD');
  const last = existsSync(lastGood) ? readFileSync(lastGood, 'utf8').trim() : fallback();
  const { plan, text } = summaryBetween(last, head);
  appendFileSync(process.env.GITHUB_OUTPUT!, `run=${plan.run}\nsha=${head}\nlast_good=${last}\n`);
  if (plan.run) writeFileSync(summary, text);
  else console.log('No new merges since the last good run');
};

const reportFailure = (summary: string) => {
  const lastGood = process.env.LAST_GOOD_SHA ?? '';
  const message = existsSync(summary)
    ? readFileSync(summary, 'utf8')
    : lastGood ? summaryBetween(lastGood, git('rev-parse', 'HEAD')).text : '';
  if (!message) return;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message);
  process.stderr.write(message);
};

const directory = process.env.RUNNER_TEMP;
if (!directory || process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Nightly verification requires the main schedule');
const lastGood = join(directory, 'tutor-last-good.txt');
const summary = join(directory, 'tutor-nightly-merges.txt');
if (process.argv[2] === 'preflight') preflight(lastGood, summary);
else if (process.argv[2] === 'failure') reportFailure(summary);
