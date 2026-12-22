// Criterion NOLEDGER (docs/SPEC-code-guards.md section 7): a repository with no ledger files and no hooks, holding this
// checkout's real R111 guarded tests, run through the `verify:checks` entry. The reviewed base is origin/main.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanupTempDirs, git, makeTempDir } from '../check-repo-fixture';
import { readRepoFiles, repoRoot } from '../checks/repo-files';
import { isCode } from '../checks/types';
import { extract } from './extract';
import { BINDINGS_FILE, LEDGER_FILE } from './ledger';

// The checkout itself, also from a mutation sandbox inside it, where Git lists nothing and sources are instrumented.
// The test files, run.ts and tsx all come from there, so the child judges the repository's code and never a mutant.
const root = repoRoot(fileURLToPath(new URL('.', import.meta.url)));
const RUN = join(root, 'qa/src/checks/run.ts');
const TSX = join(root, 'node_modules/.bin/tsx');
const OPTIONS = { timeout: 30_000 };

const GUARDS = extract(readRepoFiles(root, isCode)).guards;
const R111 = GUARDS.filter((g) => g.correction === 'R111');
const FILES = [...new Set(R111.map((g) => g.file))];
const named = (guards: typeof GUARDS) => guards.map((g) => `${g.key} (${g.file}): removed`);
// Those files guard other corrections too, so deleting one loses every key in it, not only R111's.
const lost = (files: string[]) => named(GUARDS.filter((g) => files.includes(g.file)));

let repo = '';
let env: NodeJS.ProcessEnv = {};
let base = '';

const put = (path: string, text: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
};
const commit = () => {
  git(repo, env, ['add', '-A']);
  git(repo, env, ['commit', '-q', '-m', 'c']);
};
const verifyChecks = () => {
  const r = spawnSync(TSX, [RUN], { cwd: repo, env, encoding: 'utf8' });
  const lines = r.stdout.split('\n');
  return { status: r.status, output: `${r.stdout}${r.stderr}`, c5: lines.filter((l) => /^C5 (?!note)/.test(l)) };
};
/** The run fails, and its C5 lines are exactly these, one each. */
const failsNaming = (expected: string[]) => {
  const r = verifyChecks();
  expect(r.status, r.output).toBe(1);
  expect(r.c5, r.output).toHaveLength(expected.length);
  expected.forEach((text) => expect(r.c5.join('\n')).toContain(text));
};

beforeAll(() => {
  repo = makeTempDir('qa-no-ledger-');
  // Nothing is inherited but PATH: a GIT_* variable set by a hook cannot point these commands at the real repository.
  env = { PATH: process.env.PATH, HOME: makeTempDir('qa-no-ledger-home-'), GIT_CONFIG_NOSYSTEM: '1' };
  git(repo, env, ['init', '-q', '-b', 'main']);
  [['user.email', 'qa@example.invalid'], ['user.name', 'qa'], ['commit.gpgsign', 'false']]
    .forEach(([k, v]) => git(repo, env, ['config', k!, v!]));
  // The C10 baseline comes too: a copied file may hold reviewed debt, and the untouched repository must be clean.
  [...FILES, 'qa/code-limits.txt'].forEach((file) => put(file, readFileSync(join(root, file), 'utf8')));
  put('qa/unused-exports.txt', ''); // the runner reads it unconditionally
  commit();
  base = git(repo, env, ['rev-parse', 'HEAD']).trim();
  git(repo, env, ['update-ref', 'refs/remotes/origin/main', base]);
}, OPTIONS.timeout);
beforeEach(() => { git(repo, env, ['checkout', '-q', '--detach', base]); });
afterAll(cleanupTempDirs);

describe('NOLEDGER: R111 holds with no ledger files and no hooks', () => {
  it('has no C5 finding while the guarded tests are untouched', OPTIONS, () => {
    expect(FILES.length).toBeGreaterThan(1);
    expect([LEDGER_FILE, BINDINGS_FILE].filter((p) => existsSync(join(repo, p)))).toEqual([]);
    const r = verifyChecks();
    expect(r.output).toMatch(/^verify:checks — .*\bC5\b/m);
    expect([r.status, r.c5], r.output).toEqual([0, []]);
  });

  it('names the key and file when one guarded test file is deleted', OPTIONS, () => {
    const file = FILES.at(-1)!;
    rmSync(join(repo, file));
    commit();
    failsNaming(lost([file]));
  });

  it('names every R111 key when all guarded tests are deleted', OPTIONS, () => {
    FILES.forEach((file) => rmSync(join(repo, file)));
    commit();
    expect(lost(FILES)).toEqual(expect.arrayContaining(named(R111)));
    failsNaming(lost(FILES));
  });

  it('fails when the guards are removed and the tests stay', OPTIONS, () => {
    FILES.forEach((file) => {
      const text = readFileSync(join(repo, file), 'utf8');
      put(file, text.replace(/\{ meta: \{ guards: \['R111\.\d+'\] \} \}, /g, ''));
    });
    expect(extract(FILES.map((path) => ({ path, text: readFileSync(join(repo, path), 'utf8') }))).guards
      .filter((g) => g.correction === 'R111')).toEqual([]);
    commit();
    failsNaming(named(R111));
  });
});
