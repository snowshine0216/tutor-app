import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { classifyGit } from './git';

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
