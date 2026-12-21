import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { containedModelFiles, createRunDir, repoRelativeProblem } from './check-contain';
import { readArtifacts, readReceipt, writeReceipt } from './check-run-files';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'tutor-contain-')); dirs.push(d); return d; };
const SENTINEL = 'EXTERNAL SENTINEL';
const outside = (): string => { const f = join(tmp(), 'sentinel.txt'); writeFileSync(f, SENTINEL); return f; };
const model = (files: string[]) => ({ m: { id: 'm', events: [], files } });

describe('model file containment', () => {
  it('accepts only repo-relative paths without traversal', () => {
    expect(['a/b.ts', 'b.ts'].map(repoRelativeProblem)).toEqual([null, null]);
    for (const bad of ['', '/etc/passwd', '../x', 'a/../../x', 'a\0b', 'C:\\x']) expect(repoRelativeProblem(bad)).toMatch(/repo-relative/);
  });

  it('reads a regular file inside the repository', () => {
    const root = tmp();
    writeFileSync(join(root, 'ok.ts'), 'x');
    const { read, problems } = containedModelFiles(root, model(['ok.ts']));
    expect([problems, new TextDecoder().decode(read('ok.ts')!)]).toEqual([[], 'x']);
  });

  it('refuses traversal, absolute paths, symlinks to outside files and directories', () => {
    const root = tmp();
    const sentinel = outside();
    symlinkSync(sentinel, join(root, 'link.ts'));
    mkdirSync(join(root, 'dir'));
    const files = ['../escape.ts', sentinel, 'link.ts', 'dir'];
    const { read, problems } = containedModelFiles(root, model(files));
    expect(problems).toHaveLength(4);
    expect(files.map((f) => read(f))).toEqual([null, null, null, null]);
    expect(readFileSync(sentinel, 'utf8')).toBe(SENTINEL);
  });
});

describe('receipt and run directory containment', () => {
  const run = (): string => { const d = tmp(); ['report.json', 'tests.json', 'corrections.json'].forEach((f) => writeFileSync(join(d, f), '{}')); return d; };

  it('writeReceipt refuses to follow a pre-existing receipt.json symlink', () => {
    const dir = run();
    const sentinel = outside();
    symlinkSync(sentinel, join(dir, 'receipt.json'));
    expect(() => writeReceipt(dir, { sha: 'a', dirty: false, startedAt: 't' })).toThrow(/symbolic link/);
    expect(readFileSync(sentinel, 'utf8')).toBe(SENTINEL);
  });

  it('writeReceipt replaces an earlier regular receipt', () => {
    const dir = run();
    writeReceipt(dir, { sha: 'a', dirty: false, startedAt: 't' });
    writeReceipt(dir, { sha: 'b', dirty: false, startedAt: 't' });
    expect(readReceipt(dir)!.sha).toBe('b');
    expect(Object.keys(readArtifacts(dir))).toContain('report.json');
  });

  it('createRunDir refuses a pre-existing symlink as the run directory', () => {
    const runs = tmp();
    const external = tmp();
    symlinkSync(external, join(runs, '20261221-000000-abc1234'));
    expect(() => createRunDir(runs, '20261221-000000-abc1234')).toThrow(/symbolic link/);
    writeFileSync(join(external, 'keep'), SENTINEL);
    expect(readFileSync(join(external, 'keep'), 'utf8')).toBe(SENTINEL);
  });

  it('createRunDir creates a fresh directory and accepts an existing real one', () => {
    const runs = join(tmp(), 'nested');
    expect(createRunDir(runs, 'r1')).toBe(join(runs, 'r1'));
    expect(createRunDir(runs, 'r1')).toBe(join(runs, 'r1'));
  });
});
