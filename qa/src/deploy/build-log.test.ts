import { describe, expect, it } from 'vitest';
import { runDeploy } from '../../../deploy/src/run';
import { makeWorld, pushTip } from './harness';
import { CHILD_MAX_BUFFER, CHILD_TIMEOUT_MS } from '../../../deploy/src/spawn';
import './test-timeout';

describe('build failure logs', () => {
  it('logs the last 40 lines of a failed build', async () => {
    const world = makeWorld();
    pushTip(world, 'noisy-build');
    const lines = Array.from({ length: 50 }, (_, i) => `line-${i + 1}`).join('\n');
    world.io.run = async (call) => call.argv.join(' ').includes('npm ci')
      ? { status: 1, stdout: lines, stderr: '' }
      : { status: 0, stdout: '', stderr: '' };
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(world.logs.join('\n')).toContain('line-50');
    expect(world.logs.join('\n')).not.toContain('line-10');
  });

  it('gives every child a timeout and a raised maxBuffer', () => {
    expect(CHILD_TIMEOUT_MS).toBeGreaterThan(0);
    expect(CHILD_MAX_BUFFER).toBeGreaterThan(1024 * 1024);
  });
});
