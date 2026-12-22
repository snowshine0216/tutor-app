// Integration: the review:codex CLI on throwaway git repos, with a stub codex that records whether it was called and
// what it was sent (T54 Codex review #1 #3 #5 #8 #9 #10: the refusals must hold on what the CLI really sends).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// These tests spawn the CLI or git child processes; a loaded CI runner needs far more than the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

const ROOT = resolve(__dirname, '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'qa', 'src', 'review-codex-cli.ts');
const KEY = `sk-proj-${'Zq7_'.repeat(8)}`;
const dirs: string[] = [];
afterEach(() => { dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })); });

const put = (repo: string, path: string, text: string) => { mkdirSync(dirname(join(repo, path)), { recursive: true }); writeFileSync(join(repo, path), text); };
const sh = (repo: string, ...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' });
const commit = (repo: string, msg: string) => { sh(repo, 'add', '-A'); sh(repo, 'commit', '-q', '-m', msg); };

const makeRepo = () => {
  const repo = mkdtempSync(join(tmpdir(), 'review-cli-'));
  dirs.push(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.email', 'qa@example.invalid');
  sh(repo, 'config', 'user.name', 'qa');
  sh(repo, 'config', 'commit.gpgsign', 'false');
  put(repo, 'qa/prompts/review.md', '# BRIEF\n');
  put(repo, 'CLAUDE.md', '# P\n\n## Non-negotiables\n- RULE ONE\n');
  put(repo, 'src/a.test.ts', "it('keeps a', { meta: { guards: ['R1.1'] } }, () => { expect(1).toBe(1); });\n");
  put(repo, 'tasks/todo.md', '- [ ] **T1 Thing** (S)\n  - Accept: TASK ONE AC.\n');
  put(repo, 'src/a.ts', 'export const a = 1;\n');
  commit(repo, 'chore: base');
  return repo;
};

const stub = (repo: string) => {
  const bin = join(repo, '..', `${repo.split('/').pop()}-codex.sh`);
  dirs.push(bin);
  writeFileSync(bin, [
    '#!/bin/sh', 'if [ "$1" = "--version" ]; then echo "codex-stub 1"; exit 0; fi', 'echo called >> "$STUB_MARK"',
    'if [ -n "$STUB_HOOK" ]; then sh -c "$STUB_HOOK"; fi',
    'out=""; while [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then out="$2"; fi; shift; done',
    'cat > "$STUB_PROMPT"', 'printf "## Findings\\n\\nNone.\\n\\nVerdict: OK — stub.\\n" > "$out"', '',
  ].join('\n'));
  chmodSync(bin, 0o755);
  return bin;
};

const review = (repo: string, ...args: string[]) => reviewWith(repo, {}, ...args);
const reviewWith = (repo: string, extra: Record<string, string>, ...args: string[]) => {
  const mark = join(repo, '.stub-called');
  const prompt = join(repo, '.stub-prompt');
  const entry = extra.LOCAL_REVIEW ? join(repo, 'offline.mts') : CLI;
  if (extra.LOCAL_REVIEW) put(repo, 'offline.mts', `
    import { reviewLocally } from '${CLI}';
    import { execFileSync } from 'node:child_process';
    import { readFileSync } from 'node:fs';
    reviewLocally((input) => {
      execFileSync(process.env.CODEX_BIN, ['-o', 'stub-reply'], { input });
      return { tool: 'stub', reply: readFileSync('stub-reply', 'utf8') };
    });
  `);
  const r = spawnSync(TSX, [entry, ...args], {
    cwd: repo, encoding: 'utf8',
    env: { ...process.env, CODEX_BIN: stub(repo), STUB_MARK: mark, STUB_PROMPT: prompt, ...extra },
  });
  return { ...r, out: r.stdout + r.stderr, called: existsSync(mark), sent: existsSync(prompt) ? readFileSync(prompt, 'utf8') : '' };
};

describe('review:codex CLI on a real repo with a stub codex', () => {
  it('r3 #5: a captured log moved out of qa/evidence/logs stays withheld', () => {
    const repo = makeRepo();
    put(repo, 'qa/evidence/logs/run.txt', 'LOG-MARKER line one\nline two\nline three\n');
    commit(repo, 'chore: log');
    mkdirSync(join(repo, 'docs'), { recursive: true });
    renameSync(join(repo, 'qa/evidence/logs/run.txt'), join(repo, 'docs/run.txt'));
    commit(repo, 'feat(x): T1 move');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status, r.out).toBe(0);
    expect(r.stdout).toContain('- docs/run.txt');
    expect(r.stdout).not.toContain('LOG-MARKER');
  }, 30000);

  it('T57 (X4-4): a captured log copied elsewhere, with the original kept, stays withheld', () => {
    const repo = makeRepo();
    put(repo, 'qa/evidence/logs/run.txt', 'LOG-MARKER line one\nline two\nline three\n');
    commit(repo, 'chore: log');
    put(repo, 'docs/run.txt', 'LOG-MARKER line one\nline two\nline three\n');
    commit(repo, 'feat(x): T1 copy');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status, r.out).toBe(0);
    expect(r.stdout).toContain('- docs/run.txt');
    expect(r.stdout).not.toContain('LOG-MARKER');
  }, 30000);

  it('T57 (X4-5): --prompt-only into a slow pipe delivers the whole prompt, last diff line included', () => {
    const repo = makeRepo();
    put(repo, 'src/big.ts', `${Array.from({ length: 20000 }, (_, i) => `export const v${i} = ${i};`).join('\n')}\nexport const END_MARKER = 1;\n`);
    commit(repo, 'feat(x): T1 big');
    const out = join(repo, '.prompt-out');
    const r = spawnSync('sh', ['-c', `"${TSX}" "${CLI}" HEAD~1 --prompt-only --max-kb 4096 | (sleep 2; cat > "${out}")`], { cwd: repo, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const got = readFileSync(out, 'utf8');
    expect(got.length).toBeGreaterThan(400_000);
    expect(got).toContain('+export const END_MARKER = 1;');
  }, 60000);

  it('r3 #7: a folder swapped for a symlink while codex runs is caught before the save', () => {
    const repo = makeRepo();
    put(repo, 'src/a.ts', 'export const a = 8;\n');
    commit(repo, 'feat(x): T1 change a');
    put(repo, 'qa/reviews/archive/keep.md', 'x');
    put(repo, 'qa/reviews-copy/t.md', 'SENTINEL');
    const hook = `rm -rf '${join(repo, 'qa/reviews/archive')}' && ln -s '${join(repo, 'qa/reviews-copy')}' '${join(repo, 'qa/reviews/archive')}'`;
    const r = reviewWith(repo, { LOCAL_REVIEW: '1', STUB_HOOK: hook }, 'HEAD~1', '--out', 'qa/reviews/archive/t.md');
    expect(r.status).toBe(2);
    expect(readFileSync(join(repo, 'qa/reviews-copy/t.md'), 'utf8')).toBe('SENTINEL');
  }, 30000);

  it('r2 #3: an image under qa/fixtures/images not listed in its MANIFEST is refused', () => {
    const repo = makeRepo();
    put(repo, 'qa/fixtures/images/her-sheet.jpg', 'pretend photo');
    put(repo, 'src/a.ts', 'export const a = 9;\n');
    commit(repo, 'feat(x): T1 add');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status).toBe(1);
    expect(r.out).toContain('qa/fixtures/images/her-sheet.jpg');
  }, 30000);

  it('r2 #3: a synthetic image listed with its sha256 in the MANIFEST passes', () => {
    const repo = makeRepo();
    const bytes = 'synthetic bytes';
    put(repo, 'qa/fixtures/images/s.png', bytes);
    put(repo, 'qa/fixtures/images/MANIFEST.json', JSON.stringify({ images: [{ file: 's.png', sha256: createHash('sha256').update(bytes).digest('hex') }] }));
    commit(repo, 'feat(x): T1 add');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status, r.out).toBe(0);
  }, 30000);

  it('r2 #4: diff.noprefix in the repo config does not hide a binary file', () => {
    const repo = makeRepo();
    sh(repo, 'config', 'diff.noprefix', 'true');
    put(repo, 'blob.bin', 'a\u0000b\u0000c');
    commit(repo, 'feat(x): T1 add');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status).toBe(1);
    expect(r.out).toContain('blob.bin');
  }, 30000);

  it('r2 #8: a review path hard-linked to another file is replaced, not written through', () => {
    const repo = makeRepo();
    put(repo, 'src/a.ts', 'export const a = 6;\n');
    commit(repo, 'feat(x): T1 change a');
    const target = join(repo, 'precious.sqlite');
    writeFileSync(target, 'DB BYTES');
    mkdirSync(join(repo, 'qa/reviews'), { recursive: true });
    linkSync(target, join(repo, 'qa/reviews/t.md'));
    const r = reviewWith(repo, { LOCAL_REVIEW: '1' }, 'HEAD~1', '--out', 'qa/reviews/t.md');
    expect(r.status, r.out).toBe(0);
    expect(readFileSync(target, 'utf8')).toBe('DB BYTES');
    expect(readFileSync(join(repo, 'qa/reviews/t.md'), 'utf8')).toContain('Verdict: OK — stub.');
  }, 30000);

  it('r2 #9: a folder inside qa/reviews linked to a sibling named reviews-… is refused', () => {
    const repo = makeRepo();
    put(repo, 'src/a.ts', 'export const a = 7;\n');
    commit(repo, 'feat(x): T1 change a');
    mkdirSync(join(repo, 'qa/reviews-copy'), { recursive: true });
    mkdirSync(join(repo, 'qa/reviews'), { recursive: true });
    symlinkSync(join(repo, 'qa/reviews-copy'), join(repo, 'qa/reviews/archive'));
    const r = review(repo, 'HEAD~1', '--out', 'qa/reviews/archive/t.md');
    expect(r.status).toBe(2);
    expect(r.called).toBe(false);
    expect(existsSync(join(repo, 'qa/reviews-copy/t.md'))).toBe(false);
  }, 30000);

  it('sends the brief, rules, task entry and diff, and saves the reply', () => {
    const repo = makeRepo();
    put(repo, 'src/a.ts', 'export const a = 2;\n');
    commit(repo, 'feat(x): T1 change a');
    const r = reviewWith(repo, { LOCAL_REVIEW: '1' }, 'HEAD~1', '--out', 'qa/reviews/t.md');
    expect(r.status, r.out).toBe(0);
    expect(r.called).toBe(true);
    ['# BRIEF', 'RULE ONE', '- R1.1 → src/a.test.ts :: keeps a', 'TASK ONE AC', '+export const a = 2;'].forEach((s) => expect(r.sent).toContain(s));
    expect(readFileSync(join(repo, 'qa/reviews/t.md'), 'utf8')).toContain('Verdict: OK — stub.');
  }, 30000);

  it('#1: a tracked .env renamed to an innocent name is refused, and codex is never called', () => {
    const repo = makeRepo();
    put(repo, '.env', 'HELLO=1\n');
    commit(repo, 'chore: env');
    renameSync(join(repo, '.env'), join(repo, 'notes.txt'));
    commit(repo, 'feat(x): T1 rename');
    const r = review(repo, 'HEAD~1', '--out', 'qa/reviews/t.md');
    expect(r.status).toBe(1);
    expect(r.out).toContain('REFUSED');
    expect(r.out).toContain('.env: .env holds the keys');
    expect(r.called).toBe(false);
  }, 30000);

  it('#5: a photo with a non-ASCII name is refused by its real path', () => {
    const repo = makeRepo();
    put(repo, 'docs/作业.jpg', 'not really a jpeg');
    commit(repo, 'feat(x): T1 add');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status).toBe(1);
    expect(r.out).toContain('docs/作业.jpg');
  }, 30000);

  it('#3: a key on an unchanged line of an evidence file that goes into the prompt is refused', () => {
    const repo = makeRepo();
    put(repo, 'qa/evidence/T1.yaml', `task: T1\nnote: ${KEY}\n`);
    commit(repo, 'chore: evidence');
    put(repo, 'src/a.ts', 'export const a = 3;\n');
    commit(repo, 'feat(x): T1 change a');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status).toBe(1);
    expect(r.out).toContain('REFUSED');
    expect(r.stdout).not.toContain(KEY);
  }, 30000);

  it('#8: a file literally named *.json does not pull the withheld lockfile into the diff', () => {
    const repo = makeRepo();
    put(repo, '*.json', '{"a": 1}\n');
    put(repo, 'package-lock.json', '{"marker": "LOCKFILE-MARKER"}\n');
    commit(repo, 'feat(x): T1 add');
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status, r.out).toBe(0);
    expect(r.stdout).toContain('- package-lock.json');
    expect(r.stdout).not.toContain('LOCKFILE-MARKER');
  }, 30000);

  it('#9: the task entry comes from the reviewed head, not the working tree', () => {
    const repo = makeRepo();
    put(repo, 'src/a.ts', 'export const a = 4;\n');
    commit(repo, 'feat(x): T1 change a');
    renameSync(join(repo, 'tasks'), join(repo, 'moved-tasks'));
    const r = review(repo, 'HEAD~1', '--prompt-only');
    expect(r.status, r.out).toBe(0);
    expect(r.stdout).toContain('TASK ONE AC');
  }, 30000);

  it('#10: --out through a symlink is refused before codex runs, and the target is untouched', () => {
    const repo = makeRepo();
    put(repo, 'src/a.ts', 'export const a = 5;\n');
    commit(repo, 'feat(x): T1 change a');
    const target = join(repo, 'precious.sqlite');
    writeFileSync(target, 'DB BYTES');
    mkdirSync(join(repo, 'qa/reviews'), { recursive: true });
    symlinkSync(target, join(repo, 'qa/reviews/t.md'));
    const r = review(repo, 'HEAD~1', '--out', 'qa/reviews/t.md');
    expect(r.status).toBe(2);
    expect(r.out).toContain('symlink');
    expect(r.called).toBe(false);
    expect(readFileSync(target, 'utf8')).toBe('DB BYTES');
  }, 30000);
});

it('T57 C4-7: external reviews are suspended even with CODEX_BIN set', () => {
  const repo = makeRepo();
  put(repo, 'src/a.ts', 'export const a = 2;\n');
  commit(repo, 'feat(x): T1 change a');
  const r = review(repo, 'HEAD~1');
  expect(r.called).toBe(false);
  expect(r.status).toBe(2);
  expect(r.out).toContain('external reviews are suspended');
});
