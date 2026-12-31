import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, readlinkSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { waitUntil } from '../../../deploy/src/health';
import { giveRelease } from '../../../deploy/src/owners';
import { preflightRelease } from '../../../deploy/src/prepare';
import { restoreDatabase } from '../../../deploy/src/restore';
import { runDeploy } from '../../../deploy/src/run';
import { backupDatabase } from '../../../deploy/src/backup';
import { writeNote } from './db-fixture';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

const realRun = (argv: readonly string[]) => {
  const ran = spawnSync(argv[0]!, argv.slice(1), { encoding: 'utf8' });
  return { status: ran.status ?? 1, stdout: ran.stdout ?? '', stderr: ran.stderr ?? '' };
};

it('keeps the execute bit on a release binary after the release is handed back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-mode-'));
  const bin = join(dir, 'esbuild');
  writeFileSync(bin, '#!/bin/sh\n');
  chmodSync(bin, 0o755);
  giveRelease(dir, `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`, realRun);
  expect(statSync(bin).mode & 0o111).not.toBe(0);
});

it('hands a release back with one chown -Rh and one chmod -R u=rwX,go=rX', () => {
  const calls: string[][] = [];
  giveRelease('/opt/tutor/releases/abc', 'root:root', (argv) => { calls.push([...argv]); return { status: 0, stdout: '', stderr: '' }; });
  expect(calls).toEqual([
    ['chown', '-Rh', 'root:root', '/opt/tutor/releases/abc'],
    ['chmod', '-R', 'u=rwX,go=rX', '/opt/tutor/releases/abc'],
  ]);
});

it('gives the preflight database file to tutor, not only the folder', async () => {
  const world = makeWorld();
  const owned: string[] = [];
  world.io.chown = (path) => { owned.push(path); };
  await preflightRelease(world.io, liveSha(world));
  expect(owned.some((path) => path.endsWith('tutor.sqlite'))).toBe(true);
});

it('does not start the app when tutor.env is missing and nothing is listening', async () => {
  const world = makeWorld();
  unlinkSync(world.layout.envFile);
  world.running.live = false;
  world.io.startLive = async () => { throw new Error('must not start'); };
  expect(await runDeploy(world.io)).toBe(0);
  expect(world.logs.join('\n')).toContain('waiting for /etc/tutor/tutor.env');
});

it('counts a failure when the switch throws after current moved', async () => {
  const world = makeWorld();
  const tip = pushTip(world, 'start-throws');
  const start = world.io.startLive;
  world.io.startLive = async () => {
    if (basename(readlinkSync(world.layout.current)) === tip) throw new Error('start failed');
    await start();
  };
  expect(await runDeploy(world.io)).not.toBe(0);
  const failed = JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).failed;
  expect(failed[tip]).toBe(1);
});

it('stops health waits at a deadline even when each try is slow', async () => {
  vi.useFakeTimers();
  try {
    let tries = 0;
    const ok = await waitUntil(async () => {
      tries += 1;
      await vi.advanceTimersByTimeAsync(40);
      return false;
    }, 120, async () => undefined);
    expect(ok).toBe(false);
    expect(tries).toBe(3);
  } finally { vi.useRealTimers(); }
});

it('takes the restored database owner from the data folder when the live file is missing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-meta-'));
  const live = join(dir, 'tutor.sqlite');
  const backup = join(dir, 'backup.sqlite');
  writeNote(backup, 'from-backup');
  await backupDatabase(backup, join(dir, 'checked.sqlite'));
  restoreDatabase(live, join(dir, 'checked.sqlite'), join(dir, 'aside'));
  expect(statSync(live).uid).toBe(statSync(dir).uid);
  expect(statSync(live).gid).toBe(statSync(dir).gid);
  const src = readFileSync(new URL('../../../deploy/src/restore.ts', import.meta.url), 'utf8');
  expect(src).toMatch(/dirname/);
  expect(src).not.toMatch(/process\.getuid/);
});

it('treats a child ended by a signal as exited', async () => {
  const { childExited } = await import('../../../deploy/src/preflight');
  expect(childExited({ exitCode: null, signalCode: 'SIGTERM' })).toBe(true);
});

it('starts user children with the absolute runuser path', () => {
  const spawn = readFileSync(new URL('../../../deploy/src/spawn.ts', import.meta.url), 'utf8');
  const preflight = readFileSync(new URL('../../../deploy/src/preflight.ts', import.meta.url), 'utf8');
  expect(spawn).toContain('/usr/sbin/runuser');
  expect(preflight).toContain('/usr/sbin/runuser');
});

it('hands a failed build folder back to root so tutor-build cannot keep writing it', async () => {
  const world = makeWorld();
  pushTip(world, 'fail-own');
  const seen: string[] = [];
  world.io.run = async (call) => {
    seen.push(call.argv.join(' '));
    if (call.argv.join(' ').includes('npm ci')) return { status: 1, stdout: '', stderr: 'no' };
    return { status: 0, stdout: '', stderr: '' };
  };
  expect(await runDeploy(world.io)).not.toBe(0);
  expect(seen.some((line) => line.includes('chown -Rh root:root'))).toBe(true);
});

it('says a deploy is running when the lock is held', async () => {
  const world = makeWorld();
  writeFileSync(join(world.layout.stateDir, 'lock'), '7\n');
  world.io.alive = (pid) => pid === 7;
  expect(await dispatch('pause', world.io)).not.toBe(0);
  expect(world.logs.join('\n')).toMatch(/deploy is running/i);
  expect(world.logs.join('\n')).toMatch(/few minutes/i);
});
