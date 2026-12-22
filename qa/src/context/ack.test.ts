import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { contextOutcome, defaultDeps, type Deps } from './deliver';
import { recordState } from './cache';
import { digest } from './delivery';
import { emit, handleEvent } from '../hooks/pretool';

afterEach(() => { vi.restoreAllMocks(); });
const base = defaultDeps();
const world = base.load();
const deps = () => ({ ...base, cacheDir: mkdtempSync(join(tmpdir(), 'ack-')), load: () => world });
const edit = { tool_name: 'Edit', tool_input: { file_path: 'qa/src/context/cache.ts' } };
const record = (d: Deps) => join(d.cacheDir, readdirSync(d.cacheDir)[0]);
const retry = (d: Deps) => contextOutcome(edit, {}, d);

it('retries every failed resolver call', { meta: { guards: ['R221.1'] } }, () => {
  const probe = vi.fn(base.resolve);
  retry({ ...deps(), resolve: probe });
  probe.mock.calls.forEach((_, index) => {
    const d = deps();
    const resolve = vi.fn<Deps['resolve']>((i, w) => {
      if (resolve.mock.calls.length === index + 1) throw new Error('resolver failed');
      return base.resolve(i, w);
    });
    expect(retry({ ...d, resolve }).warn).toContain('resolver failed');
    expect(retry(d).reason).toBeDefined();
  });
  expect(probe).toHaveBeenCalledTimes(1);
});

it('reclaims an empty record', { meta: { guards: ['R221.2'] } }, () => {
  const d = deps();
  const first = retry(d);
  writeFileSync(record(d), '');
  expect(retry(d).reason).toBeDefined();
  expect(first.reason).toBeDefined();
});

const crash = () => { throw new Error('crash'); };
const run = (d: Deps) => handleEvent(JSON.stringify(edit), {}, async () => () => retry(d));
it.each([1, 2, 3, 4])('recovers after crash at step %i', async (step) => {
  const d = deps();
  const output = await run(step === 1 ? { ...d, resolve: crash } : d);
  const write = vi.fn((value: string) => {
    expect(readFileSync(record(d), 'utf8')).toMatch(/^pending /);
    if (step === 2) crash();
    expect(value).toContain('Context delivered');
  });
  if (step > 1) expect(readFileSync(record(d), 'utf8')).toMatch(/^pending /);
  expect(() => {
    if (step === 1) throw new Error(output.stderr);
    emit(step === 3 ? { ...output, acknowledge: crash } : output, write);
    crash();
  }).toThrow('crash');
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30_001);
  if (step < 4) expect(retry(d).reason).toBeDefined();
  else checkDelivered(d, output.stdout, write);
});

const checkDelivered = (d: Deps, stdout: string, write: ReturnType<typeof vi.fn>) => {
  expect(write).toHaveReturned();
  expect(retry(d)).toEqual({});
  const hash = digest(JSON.parse(stdout).hookSpecificOutput.permissionDecisionReason);
  expect(readFileSync(record(d), 'utf8')).toBe(`delivered ${hash}\n`);
};

it('allows a parallel hook with a note until the pending lease expires', async () => {
  const d = deps();
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now);
  await run(d);
  expect(readFileSync(record(d), 'utf8')).toBe(`pending ${process.pid} ${now}\n`);
  writeFileSync(record(d), `pending 123 ${now - 30_000}\n`);
  expect(await run(d)).toEqual({ stdout: '', stderr: 'context delivery pending in another hook, allowing concurrent write\n' });
  vi.spyOn(Date, 'now').mockReturnValue(now + 1);
  expect((await run(d)).stdout).toContain('Context delivered');
});

it.each(['delivered\n', 'delivered 0123456789abcdef\n', 'garbage', 'pending 0 1\n'])('reclaims invalid record %s', (text) => {
  const d = deps();
  retry(d);
  writeFileSync(record(d), text);
  expect(retry(d).reason).toBeDefined();
});

it('accepts only complete pending records within the lease', () => {
  const d = deps();
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now);
  retry(d);
  const pending = `pending 1 ${now}\n`;
  for (const text of [`x${pending}`, `${pending}x`, `pending 1 ${now + 1}\n`]) {
    writeFileSync(record(d), text);
    expect(retry(d).reason).toBeDefined();
  }
  expect(retry(d).warn).toContain('pending');
});

it('keeps the default cache private per user and skips disabled context', () => {
  expect(base.cacheDir).toBe(join(tmpdir(), `tutor-context-hook-${process.getuid!()}`));
  expect(base.root).toBe(join(import.meta.dirname, '../../../'));
  const d = deps();
  expect(contextOutcome(edit, { TUTOR_CONTEXT_HOOK: 'off' }, d)).toEqual({});
  expect(readdirSync(d.cacheDir)).toEqual([]);
});

it('keys the claim by the rendered brief even when the declarations are absent', () => {
  const d = { ...deps(), root: mkdtempSync(join(tmpdir(), 'ctx-root-')) };
  const first = retry(d);
  expect(first.reason).toBeDefined();
  const key = [d.root, 'nosession', edit.tool_input.file_path, digest(first.reason!), digest('absent')].join('|');
  expect(recordState(d.cacheDir, key, digest(first.reason!))).toBe('pending');
});

it('refuses a cache owned by someone else', () => {
  const d = deps();
  vi.spyOn(process, 'getuid').mockReturnValue(-1);
  expect(retry(d).warn).toContain('not owned by this user');
  expect(readdirSync(d.cacheDir)).toEqual([]);
});

it('a failed acknowledgement after the brief is written never throws out of emit', { meta: { guards: ['R221.3'] } }, () => {
  const written: string[] = [];
  expect(() => emit({ stdout: 'brief', stderr: '', acknowledge: () => { throw new Error('disk full'); } }, (t) => { written.push(t); })).not.toThrow();
  expect(written).toEqual(['brief']);
});
