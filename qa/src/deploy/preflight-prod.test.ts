import { describe, expect, it } from 'vitest';
import { preflightDir } from '../../../deploy/src/prepare';
import { startPreflightProcess, stopChild } from '../../../deploy/src/preflight';
import { makeWorld } from './harness';
import './test-timeout';

describe('preflight process and folder', () => {
  it('puts the preflight database in a tutor-owned folder named by sha', () => {
    const world = makeWorld();
    expect(preflightDir(world.layout, 'abc')).toBe(`${world.layout.preflightRoot}/abc`);
    expect(world.layout.preflightRoot).not.toBe(world.layout.stateDir);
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
    const { preflightRelease } = await import('../../../deploy/src/prepare');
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
