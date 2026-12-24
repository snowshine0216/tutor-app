import { afterEach, describe, expect, it } from 'vitest';
import { runDeploy } from '../../../deploy/src/run';
import { makeWorld, pushTip } from './harness';
import './test-timeout';

const KEYS = ['DEEPSEEK_API_KEY', 'DASHSCOPE_API_KEY', 'DOUBAO_API_KEY'];

afterEach(() => { KEYS.forEach((k) => { delete process.env[k]; }); });

describe('deploy secrets', () => {
  it('gives build and preflight children an explicit environment with no provider keys', async () => {
    const world = makeWorld();
    pushTip(world, 'secret-tip');
    process.env.DEEPSEEK_API_KEY = 'fake-a';
    process.env.DASHSCOPE_API_KEY = 'fake-b';
    process.env.DOUBAO_API_KEY = 'fake-c';
    expect(await runDeploy(world.io)).toBe(0);
    const childEnvs = [...world.spawns.map((s) => s.env), ...world.preflightEnvs];
    expect(childEnvs.length).toBeGreaterThan(0);
    childEnvs.forEach((env) => KEYS.forEach((k) => expect(env[k]).toBeUndefined()));
    world.spawns.forEach((call) => expect(Object.keys(call.env).sort()).toEqual(['HOME', 'LANG', 'PATH']));
    world.preflightEnvs.forEach((env) => expect(Object.keys(env).sort()).toEqual(['HOME', 'HOST', 'LANG', 'NODE_ENV', 'PATH', 'PORT', 'TUTOR_DATA_DIR', 'TZ']));
    expect(world.logs.join('\n')).not.toMatch(/fake-[abc]/);
  });
});
