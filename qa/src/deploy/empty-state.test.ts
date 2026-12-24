import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

describe('empty or missing state is not a new install', () => {
  it('treats an empty state.json as unreadable, rebuilds from current, and pauses', { meta: { guards: ['R285.1'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    pushTip(world, 'after-empty');
    writeFileSync(join(world.layout.stateDir, 'state.json'), '');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(live);
    expect(readdirSync(world.layout.stateDir).some((name) => name.startsWith('state.json.broken'))).toBe(true);
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(true);
    expect(world.running.live).toBe(true);
  });

  it('rebuilds and pauses when state.json is missing but current exists', { meta: { guards: ['R285.2'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    pushTip(world, 'after-missing-state');
    unlinkSync(join(world.layout.stateDir, 'state.json'));
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(live);
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(true);
    expect(world.running.live).toBe(true);
  });

  it('rebuilds a broken state before resume so the pause file is cleared', { meta: { guards: ['R285.3'] } }, async () => {
    const world = makeWorld();
    writeFileSync(join(world.layout.stateDir, 'state.json'), '{');
    expect(await dispatch('resume', world.io)).toBe(0);
    expect(world.logs.join('\n')).toMatch(/resumed/);
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(false);
    expect(readdirSync(world.layout.stateDir).some((name) => name.startsWith('state.json.broken'))).toBe(true);
  });
});
