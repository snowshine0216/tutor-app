import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { classifyGit } from './git';
import { changedPaths } from './git-diff';
import { changedPathsFromGit } from '../parent-review';
const sandbox = (test: (dir: string, git: (...args: string[]) => string, write: (path: string, text: string) => void) => void) => {
  const work = join(import.meta.dirname, '../../runs');
  mkdirSync(work, { recursive: true });
  const dir = mkdtempSync(join(work, 'blast-test-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T153', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  const write = (path: string, text: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  try {
    git('init', '-q', '-b', 'main');
    test(dir, git, write);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
const policy = JSON.stringify({
  schema: 1, large: ['^qa/', '^deploy/'], medium: ['^backend/'], small: ['^docs/'],
  tests: '\\.test\\.tsx?$', web: '^web/', product: '^(backend|web)/', externals: [],
});

it('loads only the Git base policy and classifies bootstrap, policy edits and renamed old paths as Large', { meta: { guards: ['R362.7'] } }, () => {
  sandbox((dir, git, write) => {
    write('deploy/start.sh', 'true\n');
    git('add', '.'); git('commit', '-qm', 'old main'); git('branch', 'old-main');
    write('qa/blast-policy.json', policy);
    git('add', '.'); git('commit', '-qm', 'policy');
    expect(classifyGit(dir, { base: 'old-main' }).reasons.join()).toMatch(/policy missing/);
    git('checkout', '-qb', 'candidate');
    write('qa/blast-policy.json', JSON.stringify({ ...JSON.parse(policy), large: ['^never/'], small: ['.*'] }));
    git('mv', 'deploy/start.sh', 'renamed-start.sh');
    git('add', '.'); git('commit', '-qm', 'change policy and move script');
    expect(classifyGit(dir, { base: 'main' })).toMatchObject({ level: 'Large' });
    expect(classifyGit(dir, { base: 'main' }).reasons.join()).toContain('deploy/start.sh: protected path');
  });
});

it('counts working tree deletions and added files, but recomputation ignores the checkout', { meta: { guards: ['R362.8'] } }, () => {
  sandbox((dir, git, write) => {
    write('qa/blast-policy.json', policy);
    write('docs/guide.md', 'old');
    git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'candidate');
    git('rm', 'docs/guide.md');
    write('unlisted/file', 'new');
    expect(classifyGit(dir, { base: 'main', working: true }).level).toBe('Large');
    expect(classifyGit(dir, { base: 'main' }).level).toBe('Small');
    expect(classifyGit(dir, { base: 'absent' }).level).toBe('Large');
    expect(classifyGit(dir, { base: 'main', full: true }).level).toBe('Large');
  });
});

it('escalates a broken import in otherwise Medium code', { meta: { guards: ['R362.20'] } }, () => {
  sandbox((dir, git, write) => {
    write('qa/blast-policy.json', policy);
    write('backend/src/service.ts', 'export const okay = true;');
    git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'candidate');
    write('backend/src/service.ts', "export { broken } from './missing';");
    git('add', '.'); git('commit', '-qm', 'broken import');
    const blast = classifyGit(dir, { base: 'main' });
    expect(blast.level).toBe('Large');
    expect(blast.reasons.join()).toContain('unresolved import ./missing');
  });
});

it('treats deleted modules with surviving importers as unresolved in both applications', { meta: { guards: ['R362.21'] } }, () => {
  sandbox((dir, git, write) => {
    write('qa/blast-policy.json', policy);
    write('qa/feature-map.yaml', JSON.stringify({ journeys: [{
      id: 'J1', routes: ['/read'], spec: 'qa/e2e/journeys/j1-read.spec.ts', cases: ['J1 read'], steps: ['1 read'], caseSteps: { 'J1 read': ['1 read'] },
    }] }));
    write('web/src/App.tsx', "import { Read } from './pages/Read'; const PAGES = { '/read': Read };");
    write('web/src/pages/Read.tsx', "export { View as Read } from '../part';");
    write('web/src/part.ts', 'export const View = () => null;');
    write('backend/src/route.ts', "export { serve } from './handler';");
    write('backend/src/handler.ts', 'export const serve = () => null;');
    git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'candidate');
    git('rm', 'web/src/part.ts');
    expect(classifyGit(dir, { base: 'main', working: true }).reasons.join()).toContain('unresolved import ../part');
    git('restore', '--staged', '--worktree', 'web/src/part.ts');
    git('rm', 'backend/src/handler.ts');
    expect(classifyGit(dir, { base: 'main', working: true }).reasons.join()).toContain('unresolved import ./handler');
  });
});

it('resolves a staged new web module from the worktree', { meta: { guards: ['R362.22'] } }, () => {
  sandbox((dir, git, write) => {
    write('qa/blast-policy.json', policy);
    write('qa/feature-map.yaml', JSON.stringify({ journeys: [{
      id: 'J1', routes: ['/read'], spec: 'qa/e2e/journeys/j1-read.spec.ts', cases: ['J1 read'], steps: ['1 read'], caseSteps: { 'J1 read': ['1 read'] },
    }] }));
    write('web/src/App.tsx', "import { Read } from './pages/Read'; const PAGES = { '/read': Read };");
    write('web/src/pages/Read.tsx', 'export const Read = () => null;');
    git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'candidate');
    write('web/src/pages/Read.tsx', "export { View as Read } from '../staged';");
    write('web/src/staged.ts', 'export const View = () => null;');
    git('add', 'web/src');
    expect(classifyGit(dir, { base: 'main', working: true })).toMatchObject({ level: 'Small', journeys: ['J1'] });
  });
});

const nightly = (dir: string, command: string) => spawnSync(process.execPath, [join(import.meta.dirname, 'night-cli.ts'), command], {
  cwd: dir, encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: dir, GITHUB_REF: 'refs/heads/main',
    GITHUB_OUTPUT: join(dir, 'output'), GITHUB_STEP_SUMMARY: join(dir, 'summary') },
});

const installNightly = (git: (...args: string[]) => string, write: (path: string, text: string) => void) => {
  git('commit', '--allow-empty', '-qm', 'Before rollout');
  write('.github/workflows/verify-nightly.yml', 'schedule fixture');
  git('add', '.'); git('commit', '-qm', 'Install nightly (#50)');
  git('checkout', '-qb', 'candidate'); git('commit', '--allow-empty', '-qm', 'Worksheet fix');
  git('checkout', '-q', 'main'); git('merge', '--no-ff', '-qm', 'Merge pull request #51 from fixture', 'candidate');
};

it('bootstraps the nightly Git history and stops once its tip has a passing marker', { meta: { guards: ['R362.23'] }, timeout: 60_000 }, () => {
  sandbox((dir, git, write) => {
    installNightly(git, write);
    const first = nightly(dir, 'preflight');
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    expect(readFileSync(join(dir, 'output'), 'utf8')).toMatch(/^run=true/m);
    expect(nightly(dir, 'failure').status).toBe(0);
    const summary = readFileSync(join(dir, 'summary'), 'utf8');
    expect(summary).toContain('Install nightly (#50)');
    expect(summary).toContain('Merge pull request #51');
    write('tutor-last-good.txt', git('rev-parse', 'HEAD'));
    expect(nightly(dir, 'preflight').status).toBe(0);
    expect(readFileSync(join(dir, 'output'), 'utf8')).toMatch(/^run=false/m);
  });
});

const setupShadowRepo = (git: (...args: string[]) => string, write: (path: string, text: string) => void) => {
  write('qa/blast-policy.json', policy);
  write('deploy/start.sh', 'old\n');
  git('add', '.'); git('commit', '-qm', 'remote base');
  const remoteBase = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', remoteBase);
  git('checkout', '-qb', 'feat');
  write('deploy/start.sh', 'changed\n');
  git('add', '.'); git('commit', '-qm', 'touch deploy');
  return { remoteBase, tip: git('rev-parse', 'HEAD') };
};

it('uses refs/remotes/origin/main instead of a local branch or tag named origin/main', { meta: { guards: ['R362.36'] } }, () => {
  sandbox((dir, git, write) => {
    const { remoteBase, tip } = setupShadowRepo(git, write);
    git('branch', 'origin/main', tip);
    expect(classifyGit(dir)).toMatchObject({ base: remoteBase, level: 'Large' });
    git('branch', '-D', 'origin/main');
    git('tag', 'origin/main', tip);
    expect(classifyGit(dir)).toMatchObject({ base: remoteBase, level: 'Large' });
  });
});

const setupSubmoduleDiff = (git: (...args: string[]) => string, write: (path: string, text: string) => void) => {
  write('qa/blast-policy.json', policy);
  write('docs/note.md', 'base\n');
  git('add', '.'); git('commit', '-qm', 'base');
  const baseSha = git('rev-parse', 'HEAD');
  git('checkout', '-qb', 'feat');
  git('update-index', '--add', '--cacheinfo', `160000,${baseSha},qa/sub`);
  write('qa/src/blast/level.ts', 'changed\n');
  git('add', 'qa/src/blast/level.ts'); git('commit', '-qm', 'change qa and submodule');
  git('config', 'diff.relative', 'true');
  git('config', 'diff.ignoreSubmodules', 'all');
  return { baseSha, tip: git('rev-parse', 'HEAD') };
};

it('ignores diff.relative from a subfolder and diff.ignoreSubmodules for gitlinks', { meta: { guards: ['R362.41'] } }, () => {
  sandbox((dir, git, write) => {
    const { baseSha, tip } = setupSubmoduleDiff(git, write);
    const fromSub = changedPathsFromGit(join(dir, 'docs'), baseSha, tip);
    expect(fromSub).toEqual(expect.arrayContaining(['qa/src/blast/level.ts', 'qa/sub']));
    const diffs = changedPaths(join(dir, 'docs'), baseSha, tip, false);
    expect(diffs.map(d => d.path)).toEqual(expect.arrayContaining(['qa/src/blast/level.ts', 'qa/sub']));
    expect(diffs.find(d => d.path === 'qa/sub')?.special).toBe(true);
  });
});

it('reports unresolved imports in changed web tests and otherwise Medium web sources', { meta: { guards: ['R362.60'] } }, () => {
  sandbox((dir, git, write) => {
    write('qa/blast-policy.json', JSON.stringify({ ...JSON.parse(policy), medium: ['^web/src/settings/'] }));
    git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'candidate');
    const paths = ['web/src/example.test.ts', 'web/src/settings/model.ts'];
    for (const path of paths) {
      write(path, "import './missing';");
      expect.soft(classifyGit(dir, { base: 'main', working: true })).toMatchObject({
        level: 'Large', reasons: [expect.stringContaining(path + ': unresolved import ./missing')],
      });
      write(path, 'export {};');
    }
  });
});
