import { describe, expect, it } from 'vitest';
import { startUnit, stopUnit } from '../../../deploy/src/systemd';

describe('systemctl results', () => {
  it('confirms the unit is inactive before returning from stop', async () => {
    const calls: string[][] = [];
    const spawn = (args: readonly string[]) => {
      calls.push([...args]);
      if (args[0] === 'is-active') return { status: 3, stdout: 'inactive\n', stderr: '' };
      return { status: 0, stdout: '', stderr: '' };
    };
    await stopUnit(spawn, 'tutor.service');
    expect(calls[0]).toEqual(['stop', 'tutor.service']);
    expect(calls.some((c) => c[0] === 'is-active')).toBe(true);
  });

  it('fails stop when the unit stays active', async () => {
    const spawn = (args: readonly string[]) =>
      args[0] === 'is-active' ? { status: 0, stdout: 'active\n', stderr: '' } : { status: 0, stdout: '', stderr: '' };
    await expect(stopUnit(spawn, 'tutor.service')).rejects.toThrow(/inactive|stop/i);
  });

  it('runs reset-failed before every start', async () => {
    const calls: string[][] = [];
    const spawn = (args: readonly string[]) => { calls.push([...args]); return { status: 0, stdout: '', stderr: '' }; };
    await startUnit(spawn, 'tutor.service');
    expect(calls[0]).toEqual(['reset-failed', 'tutor.service']);
    expect(calls[1]).toEqual(['start', 'tutor.service']);
  });

  it('fails start when systemctl start returns non-zero', async () => {
    const spawn = (args: readonly string[]) =>
      args[0] === 'start' ? { status: 1, stdout: '', stderr: 'start failed' } : { status: 0, stdout: '', stderr: '' };
    await expect(startUnit(spawn, 'tutor.service')).rejects.toThrow(/start/i);
  });
});
