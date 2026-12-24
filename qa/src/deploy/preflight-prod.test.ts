import { describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { preflightDir, preflightRelease } from '../../../deploy/src/prepare';
import { startPreflightProcess, stopChild } from '../../../deploy/src/preflight';
import { makeWorld } from './harness';
import './test-timeout';

describe('preflight process and folder', () => {
  it('puts the preflight database in a tutor-owned folder named by sha', () => {
    const world = makeWorld();
    expect(preflightDir(world.layout, 'abc')).toBe(`${world.layout.preflightRoot}/abc`);
    expect(world.layout.preflightRoot).not.toBe(world.layout.stateDir);
  });

  it('removes the previous preflight folder before staging a new copy', { meta: { guards: ['R295.4'] } }, async () => {
    const world = makeWorld();
    const leftover = preflightDir(world.layout, 'retry');
    mkdirSync(leftover);
    const stale = join(leftover, 'leftover');
    const target = join(world.root, 'untouched');
    writeFileSync(target, 'keep');
    chmodSync(target, 0o640);
    writeFileSync(stale, 'old');
    symlinkSync(target, join(leftover, 'tutor.sqlite'));
    world.io.startPreflight = async () => {
      expect(existsSync(stale)).toBe(false);
      return { stop: async () => undefined };
    };
    await preflightRelease(world.io, 'retry');
    expect(readFileSync(target, 'utf8')).toBe('keep');
    expect(statSync(target).mode & 0o777).toBe(0o640);
  });

  it('starts the preflight child as user tutor with the injected spawn', async () => {
    const calls: { bin: string; args: readonly string[]; cwd: string }[] = [];
    const child = { kill: () => true, exitCode: null as number | null, once: () => child };
    const spawn = (bin: string, args: readonly string[], opts: { cwd: string }) => {
      calls.push({ bin, args, cwd: opts.cwd });
      return child;
    };
    await startPreflightProcess(spawn as never, {
      nodeBin: '/opt/tutor/node/bin', release: '/opt/tutor/releases/abc',
      env: { PORT: '8788' },
    });
    expect(calls[0]?.bin).toBe('runuser');
    expect(calls[0]?.args.slice(0, 3)).toEqual(['-u', 'tutor', '--']);
  });

  it('fails preflight when the child exits even if port 8788 still answers', async () => {
    const world = makeWorld();
    world.io.startPreflight = async () => ({ stop: async () => undefined, exited: () => true });
    world.io.preflightOk = async () => true;
    await expect(preflightRelease(world.io, 'dead')).rejects.toThrow(/preflight/i);
  });

  it('waits for the child to exit and then SIGKILLs after the limit', async () => {
    const signals: string[] = [];
    const listeners: (() => void)[] = [];
    const child = {
      kill: (sig: string) => {
        signals.push(sig);
        if (sig === 'SIGKILL') { child.exitCode = 1; listeners.forEach((fn) => fn()); }
        return true;
      },
      exitCode: null as number | null,
      once: (_ev: string, fn: () => void) => { listeners.push(fn); },
    };
    await stopChild(child as never, 20);
    expect(signals[0]).toBe('SIGTERM');
    expect(signals).toContain('SIGKILL');
  });
});
