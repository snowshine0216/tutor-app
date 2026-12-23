import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../..');
const TSX = join(ROOT, 'node_modules/.bin/tsx');
const CHILD = join(import.meta.dirname, 'cache-child.ts');
const ROUNDS = 8;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const start = (mode: string, cache: string, sync: string, name: string) =>
  new Promise<boolean[]>((done, fail) => {
    let out = '';
    const p = spawn(TSX, [CHILD, mode, cache, sync, String(ROUNDS), name], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (c) => (c === 0 ? done(JSON.parse(out)) : fail(new Error(`child ${name} exited ${c}`))));
  });

/** Two children against one cache dir; each round is released only when both are ready (the barrier), so they claim together. */
const race = async (mode: string): Promise<[boolean[], boolean[]]> => {
  const cache = join(mkdtempSync(join(tmpdir(), 'ctx-race-')), 'cache');
  const sync = mkdtempSync(join(tmpdir(), 'ctx-sync-'));
  const kids = Promise.all([start(mode, cache, sync, 'a'), start(mode, cache, sync, 'b')]);
  for (const i of Array.from({ length: ROUNDS }, (_, n) => n)) {
    while (!['a', 'b'].every((n) => existsSync(join(sync, `ready-${i}-${n}`)))) await sleep(2);
    writeFileSync(join(sync, `go-${i}`), '');
  }
  const [a, b] = await kids;
  return [a, b];
};

const winners = ([a, b]: [boolean[], boolean[]]) => a.map((x, i) => Number(x) + Number(b[i]));

describe('T107 review N12: the first delivery of a key is exclusive across processes', () => {
  it('two first edits of the same session and target, released together, produce exactly one denial per key', { meta: { guards: ['R207.1', 'R231.7'] }, timeout: 120_000 }, async () => {
    expect(winners(await race('edit'))).toEqual(Array(ROUNDS).fill(1));
  });

  it('claimRecord on the same key from two processes at once has exactly one winner per key', { meta: { guards: ['R207.2', 'R231.8'] }, timeout: 120_000 }, async () => {
    expect(winners(await race('claim'))).toEqual(Array(ROUNDS).fill(1));
  });
});
