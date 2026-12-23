import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { markDelivered, recordState, privateDir, claimRecord } from './cache';
import { contextOutcome, defaultDeps } from './deliver';

const hasRecord = (dir: string, key: string) => recordState(dir, key, key) === 'delivered';
const tmp = () => mkdtempSync(join(tmpdir(), 'ctx-cache-'));
const ROOT = resolve(import.meta.dirname, '../../..');
const edit = (file: string) => ({ tool_name: 'Edit', session_id: 'S', tool_input: { file_path: join(ROOT, file) } });
const READ = edit('web/src/reading/ReadButton.tsx');
const OTHER = edit('web/src/reading/Remember.tsx');

describe('T107 review #14: delivery records', () => {
  it('keeps two interleaved deliveries in one session (no shared array to overwrite)', () => {
    const dir = join(tmp(), 'cache');
    expect([hasRecord(dir, 'S|a'), hasRecord(dir, 'S|b')]).toEqual([false, false]);
    claimRecord(dir, 'S|a');
    claimRecord(dir, 'S|b');
    markDelivered(dir, 'S|a', 'S|a');
    markDelivered(dir, 'S|b', 'S|b');
    expect([hasRecord(dir, 'S|a'), hasRecord(dir, 'S|b'), hasRecord(dir, 'S|c')]).toEqual([true, true, false]);
    expect(readdirSync(dir).every((n) => n.endsWith('.rec'))).toBe(true);
  });

  it('T107 review N12: a second claim of the same key loses, a different key still wins', { meta: { guards: ['R207.3'] } }, () => {
    const dir = tmp();
    expect([claimRecord(dir, 'k'), claimRecord(dir, 'k'), claimRecord(dir, 'other')]).toEqual([true, false, true]);
  });

  it('creates a new directory with mode 0700', () => {
    const dir = join(tmp(), 'fresh');
    privateDir(dir);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });

  it('refuses a group/world-writable directory and a symlinked directory, writing nothing', { meta: { guards: ['R187.4'] } }, () => {
    const open = tmp();
    chmodSync(open, 0o777);
    expect(() => claimRecord(open, 'k')).toThrow(/writable/);
    const target = tmp();
    const link = join(tmp(), 'link');
    symlinkSync(target, link);
    expect(() => claimRecord(link, 'k')).toThrow(/symlink/);
    expect([readdirSync(open), readdirSync(target)]).toEqual([[], []]);
  });

  it('never follows a symlinked record file: it is not a delivery, and the write replaces the link', { meta: { guards: ['R187.5'] } }, () => {
    const dir = tmp();
    const victim = join(tmp(), 'victim.txt');
    writeFileSync(victim, 'keep');
    claimRecord(dir, 'k');
    const rec = join(dir, readdirSync(dir)[0]);
    rmSync(rec);
    symlinkSync(victim, rec);
    expect(hasRecord(dir, 'k')).toBe(false);
    claimRecord(dir, 'k');
    markDelivered(dir, 'k', 'k');
    expect(readFileSync(victim, 'utf8')).toBe('keep');
    expect(hasRecord(dir, 'k')).toBe(true);
  });

  it('delivery through a refused cache fails open with a warning and writes no record', () => {
    const open = tmp();
    chmodSync(open, 0o777);
    const r = contextOutcome(READ, {}, { ...defaultDeps(ROOT), cacheDir: open });
    expect(r.reason).toBeUndefined();
    expect(r.warn).toContain('fail open');
    expect(readdirSync(open)).toEqual([]);
  });

  it('two deliveries of different targets in one session both stay delivered', { meta: { guards: ['R187.3'] } }, () => {
    const d = { ...defaultDeps(ROOT), cacheDir: tmp() };
    const read = contextOutcome(READ, {}, d);
    expect(read.reason).toBeDefined();
    read.acknowledge?.();
    const other = contextOutcome(OTHER, {}, d);
    expect(other.reason).toBeDefined();
    other.acknowledge?.();
    expect(contextOutcome(READ, {}, d)).toEqual({});
    expect(contextOutcome(OTHER, {}, d)).toEqual({});
  });
});
