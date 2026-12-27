import { spawnSync } from 'node:child_process';
import type { Step } from '../report';
import { stepSkipReason } from '../steps';
import type { PlannedStep } from './selection';
const runStep = (root: string, env: NodeJS.ProcessEnv, { name, command }: PlannedStep): Step => {
  process.stdout.write(`verify: ${name} … `);
  const t0 = performance.now();
  const r = spawnSync(command, { cwd: root, env, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const status = r.status === 0 ? 'pass' : 'fail';
  process.stdout.write(`${status}\n`);
  return { name, command, status, durationMs: Math.round(performance.now() - t0), output: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error?.message ?? ''}` };
};

export const runSteps = (root: string, steps: readonly PlannedStep[], envFor: (step: string) => NodeJS.ProcessEnv): Step[] =>
  steps.reduce<Step[]>((ran, step) => {
    const { name, command, omitted } = step;
    const output = omitted ?? stepSkipReason(name, ran, process.env);
    return [...ran, output ? { name, command, status: 'skip', durationMs: 0, output } : runStep(root, envFor(name), step)];
  }, []);
