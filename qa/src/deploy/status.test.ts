import { afterEach, describe, expect, it } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { liveSha, makeWorld } from './harness';
import './test-timeout';

afterEach(() => { delete process.env.DEEPSEEK_API_KEY; });

describe('deploy status', () => {
  it('prints the live commit and never prints environment values', async () => {
    const world = makeWorld();
    process.env.DEEPSEEK_API_KEY = 'fake-s';
    expect(await dispatch('status', world.io)).toBe(0);
    expect(world.logs.join('\n')).toContain(liveSha(world));
    expect(world.logs.join('\n')).not.toContain('fake-s');
  });
});
