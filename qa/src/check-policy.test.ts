import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { formatPolicySummary, planChecks, verifyVendorPin } from './check-policy';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const tempDirs: string[] = [];

const makeTempDir = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
};

const git = (cwd: string, env: NodeJS.ProcessEnv, args: string[]) =>
  execFileSync('git', args, { cwd, env, encoding: 'utf8' });

const initFixtureRepo = (files: readonly string[]) => {
  const repo = makeTempDir('tutor-policy-repo-');
  const home = makeTempDir('tutor-policy-home-');
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  git(repo, env, ['init', '-b', 'main']);
  cpSync(join(REPO_ROOT, '.trust-loop'), join(repo, '.trust-loop'), { recursive: true });
  cpSync(join(REPO_ROOT, 'qa', 'vendor', 'trust-loop'), join(repo, 'qa', 'vendor', 'trust-loop'), { recursive: true });
  for (const rel of files) {
    const dest = join(repo, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, '// base\n');
  }
  git(repo, env, ['add', '.']);
  git(repo, env, ['commit', '-m', 'base']);
  const base = git(repo, env, ['rev-parse', 'HEAD']).trim();
  return { repo, home, env, base };
};

const commitEdit = (repo: string, env: NodeJS.ProcessEnv, rel: string, content = '// changed\n') => {
  const dest = join(repo, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content);
  git(repo, env, ['add', rel]);
  git(repo, env, ['commit', '-m', `edit ${rel}`]);
};

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('verifyVendorPin', () => {
  it('passes on the committed offline runner snapshot', () => {
    const result = verifyVendorPin(REPO_ROOT);
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it('fails when a single byte of a vendored runner file is modified', () => {
    const copy = makeTempDir('tutor-pin-tamper-');
    cpSync(join(REPO_ROOT, 'qa', 'vendor', 'trust-loop'), join(copy, 'qa', 'vendor', 'trust-loop'), { recursive: true });
    const target = join(copy, 'qa', 'vendor', 'trust-loop', 'rules.mjs');
    writeFileSync(target, `${readFileSync(target, 'utf8')} `);
    const result = verifyVendorPin(copy);
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toMatch(/digest/i);
  });
});

describe('planChecks routing with isolated HOME (no ~/.agents)', () => {
  it('routes backend/src/brain/parse.ts to unit, static, integration, property, fuzz and reports fuzz gap', () => {
    const { repo, home, env, base } = initFixtureRepo(['backend/src/brain/parse.ts']);
    commitEdit(repo, env, 'backend/src/brain/parse.ts');
    const plan = planChecks({ root: repo, base, home });
    expect(plan.requiredClasses).toEqual(['fuzz', 'integration', 'property', 'static', 'unit']);
    expect(plan.impactedCapabilities).toContain('brain.practice');
    expect(plan.gaps).toContainEqual(expect.objectContaining({ id: 'fuzz', rule: 'check.classes' }));
    const summary = formatPolicySummary(plan);
    expect(summary).toContain('brain.practice');
    expect(summary).toContain('fuzz');
    expect(summary).toContain('no native command mapped for fuzz');
  });

  it('routes shared/src/verify.ts to unit, static, property, mutation and impacts brain.practice', () => {
    const { repo, home, env, base } = initFixtureRepo(['shared/src/verify.ts']);
    commitEdit(repo, env, 'shared/src/verify.ts');
    const plan = planChecks({ root: repo, base, home });
    expect(plan.requiredClasses).toEqual(['mutation', 'property', 'static', 'unit']);
    expect(plan.impactedCapabilities).toContain('brain.practice');
  });

  it('routes backend/src/brain/practice.ts to unit, static, property, replay', () => {
    const { repo, home, env, base } = initFixtureRepo(['backend/src/brain/practice.ts']);
    commitEdit(repo, env, 'backend/src/brain/practice.ts');
    const plan = planChecks({ root: repo, base, home });
    expect(plan.requiredClasses).toEqual(['property', 'replay', 'static', 'unit']);
  });

  it('routes backend/src/voice/relay.ts to all seven voice classes and impacts voice.recovery', () => {
    const { repo, home, env, base } = initFixtureRepo(['backend/src/voice/relay.ts']);
    commitEdit(repo, env, 'backend/src/voice/relay.ts');
    const plan = planChecks({ root: repo, base, home });
    expect(plan.requiredClasses).toEqual(['browser', 'integration', 'model', 'mutation', 'replay', 'static', 'unit']);
    expect(plan.impactedCapabilities).toContain('voice.recovery');
  });

  it('flags unclassified files as classification gaps', () => {
    const { repo, home, env, base } = initFixtureRepo([]);
    commitEdit(repo, env, 'tools/unmapped.ts');
    const plan = planChecks({ root: repo, base, home });
    expect(plan.gaps).toContainEqual(expect.objectContaining({ id: 'tools/unmapped.ts', rule: 'classification' }));
  });

  it('preserves capability obligations when a classified file is renamed', () => {
    const { repo, home, env, base } = initFixtureRepo(['backend/src/brain/parse.ts']);
    git(repo, env, ['mv', 'backend/src/brain/parse.ts', 'backend/src/brain/parse-renamed.ts']);
    git(repo, env, ['commit', '-m', 'rename parser']);
    const plan = planChecks({ root: repo, base, home });
    expect(plan.changedCapabilities).toContain('brain.parse');
    expect(plan.changedCapabilities).toContain('backend.app');
    expect(plan.impactedCapabilities).toContain('brain.practice');
    expect(plan.requiredClasses).toEqual(['fuzz', 'integration', 'property', 'static', 'unit']);
    expect(plan.gaps).toContainEqual(expect.objectContaining({ id: 'fuzz', rule: 'check.classes' }));
  });
});
