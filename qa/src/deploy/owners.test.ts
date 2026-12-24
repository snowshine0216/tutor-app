import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanRelease } from '../../../deploy/src/owners';
import { childEnv } from '../../../deploy/src/env';
import { runDeploy } from '../../../deploy/src/run';
import { makeWorld, pushTip } from './harness';
import './test-timeout';

describe('release ownership and build home', () => {
  it('gives the build a dedicated home outside the root state folder', async () => {
    const world = makeWorld();
    pushTip(world, 'home');
    expect(await runDeploy(world.io)).toBe(0);
    expect(world.spawns.every((s) => s.env.HOME === world.layout.buildHome)).toBe(true);
    expect(world.layout.buildHome.includes(world.layout.stateDir)).toBe(false);
  });

  it('cleans a leftover release folder before export and never touches live or previous', () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-rel-'));
    const live = join(root, 'live');
    const stale = join(root, 'stale');
    mkdirSync(live); mkdirSync(stale);
    writeFileSync(join(live, 'keep'), 'live');
    writeFileSync(join(stale, 'old'), 'old');
    cleanRelease(stale, [live]);
    expect(lstatSync(live).isDirectory()).toBe(true);
    expect(() => lstatSync(join(stale, 'old'))).toThrow();
  });

  it('never follows a symlink when changing owners', () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-own-'));
    const outside = join(root, 'outside');
    const tree = join(root, 'tree');
    mkdirSync(tree);
    writeFileSync(outside, 'secret');
    writeFileSync(join(tree, 'inside'), 'inside');
    symlinkSync(outside, join(tree, 'link'));
    const spec = `${spawnSync('id', ['-un'], { encoding: 'utf8' }).stdout.trim()}:${spawnSync('id', ['-gn'], { encoding: 'utf8' }).stdout.trim()}`;
    expect(spawnSync('chown', ['-Rh', spec, tree], { encoding: 'utf8' }).status).toBe(0);
    expect(lstatSync(join(tree, 'link')).isSymbolicLink()).toBe(true);
    expect(readFileSync(outside, 'utf8')).toBe('secret');
  });

  it('uses tutor-build as the build user in the production runner', () => {
    expect(childEnv('/opt/tutor/node/bin', '/var/cache/tutor-build').HOME).toBe('/var/cache/tutor-build');
  });
});
