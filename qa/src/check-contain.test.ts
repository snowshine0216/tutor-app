import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { containedModelFiles, createRunDir, repoRelativeProblem, writeNoFollow } from './check-contain';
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

  it('refuses traversal, absolute paths, symlinks to outside files and directories', { meta: { guards: ['R164.3'] } }, () => {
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

  it('writeReceipt refuses to follow a pre-existing receipt.json symlink', { meta: { guards: ['R164.1'] } }, () => {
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

  it('createRunDir refuses a pre-existing symlink as the run directory', { meta: { guards: ['R164.2'] } }, () => {
    const root = tmp();
    const external = tmp();
    mkdirSync(join(root, 'runs'));
    symlinkSync(external, join(root, 'runs', 'r1'));
    expect(() => createRunDir(root, ['runs'], 'r1')).toThrow(/exists/);
    expect(readdirSync(external)).toEqual([]);
  });

  it('createRunDir refuses a symlinked qa/runs or qa ancestor and leaves the external folder empty', { meta: { guards: ['R170.1'] } }, () => {
    for (const linkAt of [['qa', 'runs'], ['qa']]) {
      const root = tmp();
      const external = tmp();
      if (linkAt.length === 2) mkdirSync(join(root, 'qa'));
      symlinkSync(external, join(root, ...linkAt));
      expect(() => createRunDir(root, ['qa', 'runs'], 'r1')).toThrow(/symbolic link/);
      expect(readdirSync(external)).toEqual([]);
    }
  });

  it('createRunDir creates missing ancestors and an exclusive fresh run folder', () => {
    const root = tmp();
    expect(createRunDir(root, ['qa', 'runs'], 'r1')).toBe(join(root, 'qa', 'runs', 'r1'));
    expect(() => createRunDir(root, ['qa', 'runs'], 'r1')).toThrow(/exists/);
  });

  it('writeNoFollow replaces a regular file but never writes through a symlink (latest)', { meta: { guards: ['R170.2'] } }, () => {
    const dir = tmp();
    const sentinel = outside();
    writeFileSync(join(dir, 'latest'), 'old');
    writeNoFollow(join(dir, 'latest'), 'new');
    expect(readFileSync(join(dir, 'latest'), 'utf8')).toBe('new');
    rmSync(join(dir, 'latest'));
    symlinkSync(sentinel, join(dir, 'latest'));
    expect(() => writeNoFollow(join(dir, 'latest'), 'x')).toThrow(/symbolic link/);
    expect(readFileSync(sentinel, 'utf8')).toBe(SENTINEL);
  });
});
