// S4 on guard declarations: the real hook on a staged index against HEAD, also in a merge. Declarations live in strings.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 60_000 });

const HOOK = fileURLToPath(new URL('./pre-commit.ts', import.meta.url));
const TSX = fileURLToPath(new URL('../../../node_modules/.bin/tsx', import.meta.url));
const A = 'qa/src/a.test.ts';
const B = 'qa/src/b.test.ts';
const LIST = 'qa/src/guards/changes.ts';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const guarded = (key: string, title = 'keeps it', body = 'expect(1).toBe(1);'): string =>
  `it('${title}', { meta: { guards: ['${key}'] } }, () => { ${body} });\n`;
const ENTRY = "{ from: 'R1.1', to: null, reason: 'r', decision: 'd' }";
const listOf = (...entries: string[]) => `export const CHANGES = [${entries.join(', ')}];\n`;

const sh = (dir: string, ...args: string[]) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
const put = (dir: string, path: string, text: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
  sh(dir, 'add', '--', path);
};
const commit = (dir: string, files: Record<string, string>) => {
  Object.entries(files).forEach(([p, text]) => put(dir, p, text));
  sh(dir, 'commit', '-q', '--allow-empty', '-m', 'c');
};
const repo = (files: Record<string, string> = { [A]: guarded('R1.1'), [LIST]: listOf() }) => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-hook-guards-'));
  dirs.push(dir);
  sh(dir, 'init', '-q', '-b', 'main');
  [['user.email', 'qa@example.invalid'], ['user.name', 'qa'], ['commit.gpgsign', 'false']].forEach(([k, v]) => sh(dir, 'config', k, v));
  commit(dir, files);
  return dir;
};
const hook = (cwd: string, approved = '') =>
  spawnSync(TSX, [HOOK], { cwd, encoding: 'utf8', env: { ...process.env, QA_APPROVED_GATE_CHANGE: approved } });
const refused = (dir: string) => {
  const r = hook(dir);
  expect(r.status, r.stderr).toBe(1);
  return r.stderr;
};
const allowed = (dir: string) => {
  const r = hook(dir);
  expect([r.status, r.stderr]).toEqual([0, '']);
};

describe('pre-commit S4: guard declarations', () => {
  it('refuses a removed guard unless the parent approves', { meta: { guards: ['R234.1'] } }, () => {
    const dir = repo();
    put(dir, A, '');
    expect(refused(dir)).toContain(`S4 ${A}`);
    expect(hook(dir, '1').status).toBe(0);
  });

  it.each([
    ['title', guarded('R1.1', 'other')],
    ['describe path', `describe('d', () => { ${guarded('R1.1')} });\n`],
    ['cases', guarded('R1.1').replace("guards: ['R1.1']", "guards: ['R1.1'], cases: ['keeps it', 'two']")],
  ])('refuses a changed %s', (_name, text) => {
    const dir = repo();
    put(dir, A, text);
    expect(refused(dir)).toContain('R1.1');
  });

  it('allows a new guard, a new body and a reformatted declaration', () => {
    const dir = repo();
    put(dir, A, `${guarded('R1.1', 'keeps it', 'expect(2).toBe(2);')}${guarded('R2.1', 'new one')}`);
    put(dir, B, guarded('R3.1'));
    allowed(dir);
  });

  it('refuses a renamed or deleted test file', () => {
    const renamed = repo();
    sh(renamed, 'mv', A, B);
    expect(refused(renamed)).toContain('R1.1');
    const deleted = repo();
    sh(deleted, 'rm', '-q', A);
    expect(refused(deleted)).toContain('R1.1');
  });

  it('refuses adding, editing or removing a change entry, and allows an empty list', () => {
    const empty = repo({ [A]: guarded('R1.1') });
    put(empty, LIST, listOf());
    allowed(empty);
    put(empty, LIST, listOf(ENTRY));
    expect(refused(empty)).toContain(`S4 ${LIST}`);
    const spent = repo({ [LIST]: listOf(ENTRY) });
    put(spent, LIST, listOf(ENTRY.replace("'r'", "'other'")));
    expect(refused(spent)).toContain('change entry');
    put(spent, LIST, listOf());
    expect(refused(spent)).toContain('change entry');
  });
});

describe('pre-commit S4 in a merge', () => {
  // side and main diverge from one commit, then main merges side without committing.
  const merging = (side: Record<string, string>, main: Record<string, string> = {}) => {
    const dir = repo();
    sh(dir, 'checkout', '-q', '-b', 'side');
    commit(dir, side);
    sh(dir, 'checkout', '-q', 'main');
    commit(dir, { 'docs/x.md': 'x\n', ...main });
    expect(sh(dir, 'merge', '--no-commit', '--no-ff', 'side').status).toBe(0);
    return dir;
  };

  it('allows what the other parent changed and added', () => {
    allowed(merging({ [A]: guarded('R1.1', 'renamed there'), [B]: guarded('R2.1'), [LIST]: listOf(ENTRY) }));
  });

  it('refuses a resolution that drops a guard either parent added', () => {
    const theirs = merging({ [B]: guarded('R2.1') });
    put(theirs, B, '');
    expect(refused(theirs)).toContain('R2.1');
    const ours = merging({ 'docs/y.md': 'y\n' }, { [B]: guarded('R3.1') });
    put(ours, B, '');
    expect(refused(ours)).toContain('R3.1');
  });
});
