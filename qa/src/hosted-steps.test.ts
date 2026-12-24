import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { PART_NAMES } from './mutation-parts';

const HEAD = 'a'.repeat(40);
const WORKFLOW = parse(readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8'));
const OPTIONS = { timeout: 30_000 };

type StubOpts = {
  verifyCode?: number;
  freshReport?: boolean;
  tsxCode?: number;
  gitStatusCode?: number;
  gitStatusOut?: string;
  mutateCode?: number;
};

const withTempDir = <T>(fn: (dir: string) => T): T => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-steps-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};

const writeExe = (path: string, lines: string[]) => {
  writeFileSync(path, ['#!/usr/bin/env bash', ...lines, ''].join('\n'));
  chmodSync(path, 0o755);
};

const writeGitStub = (bin: string, opts: StubOpts) => writeExe(join(bin, 'git'), [
  'if [ "$1" = "rev-parse" ]; then echo "$TUTOR_HEAD"; exit 0; fi',
  'if [ "$1" = "status" ]; then',
  '  [ "$2" = "--porcelain" ] && [ "$3" = "--untracked-files=normal" ] && [ "$#" -eq 3 ] || exit 99',
  `  printf '%s' ${JSON.stringify(opts.gitStatusOut ?? '')}`,
  `  exit ${opts.gitStatusCode ?? 0}`,
  'fi',
  'exit 98',
]);

const writeNpmStub = (bin: string, opts: StubOpts) => writeExe(join(bin, 'npm'), [
  'if [ "$1" = "run" ] && [ "$2" = "verify" ]; then',
  opts.freshReport ? '  echo fresh-run > qa/runs/latest' : '  :',
  `  exit ${opts.verifyCode ?? 1}`,
  'fi',
  'if [ "$#" -eq 5 ] && [ "$1" = "run" ] && [ "$2" = "-s" ] && [ "$3" = "mutate:part" ] && [ "$4" = "--" ] && [ "$5" = "$TUTOR_PART" ]; then',
  `  exit ${opts.mutateCode ?? 0}`,
  'fi',
  'exit 97',
]);

const writeTsxStub = (dir: string, opts: StubOpts) => writeExe(join(dir, 'node_modules', '.bin', 'tsx'), [
  'test -f qa/runs/latest || { echo "no verify report found" >&2; exit 1; }',
  `exit ${opts.tsxCode ?? 0}`,
]);

const setupStubs = (dir: string, opts: StubOpts): NodeJS.ProcessEnv => {
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(dir, 'node_modules', '.bin'), { recursive: true });
  mkdirSync(join(dir, 'qa', 'runs'), { recursive: true });
  writeFileSync(join(dir, 'qa', 'runs', 'latest'), 'old-accepted-run\n');
  writeGitStub(bin, opts);
  writeNpmStub(bin, opts);
  writeTsxStub(dir, opts);
  return { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}`, TUTOR_HEAD: HEAD };
};

const runBash = (dir: string, script: string, env: NodeJS.ProcessEnv) =>
  spawnSync('bash', ['-e', '-c', script], { cwd: dir, env, encoding: 'utf8' });

describe('hosted workflow step scripts', () => {
  const verifyScript = WORKFLOW.jobs.verify.steps[3].run as string;
  const mutateScript = WORKFLOW.jobs.mutate.steps[4].run as string;

  it('verify step clears latest, requires exit 1 from verify, and runs the report checker', { ...OPTIONS, meta: { guards: ['R275.10'] } }, () => {
    const run = (opts: StubOpts) => withTempDir((dir) => {
      const res = runBash(dir, verifyScript, setupStubs(dir, opts));
      return { status: res.status, latestExists: existsSync(join(dir, 'qa', 'runs', 'latest')) };
    });
    expect(run({ verifyCode: 1, freshReport: true, tsxCode: 0 }).status).toBe(0);
    expect(run({ verifyCode: 42, freshReport: false, tsxCode: 0 }).status).not.toBe(0);
    expect(run({ verifyCode: 42, freshReport: true, tsxCode: 0 }).status).not.toBe(0);
    expect(run({ verifyCode: 0, freshReport: false, tsxCode: 0 }).status).not.toBe(0);
    expect(run({ verifyCode: 0, freshReport: true, tsxCode: 0 }).status).not.toBe(0);
    expect(run({ verifyCode: 1, freshReport: false, tsxCode: 0 })).toEqual({ status: 1, latestExists: false });
    expect(run({ verifyCode: 1, freshReport: true, tsxCode: 1 }).status).not.toBe(0);
  });

  it('mutate step fails when the part fails, the tree is dirty, or git status fails', OPTIONS, () => {
    const run = (opts: StubOpts, part = 'qa-1') => withTempDir((dir) =>
      runBash(dir, mutateScript.replaceAll('${{ matrix.part }}', part), { ...setupStubs(dir, opts), TUTOR_PART: part }).status);
    for (const part of PART_NAMES) {
      expect(run({ mutateCode: 0, gitStatusCode: 0, gitStatusOut: '' }, part), part).toBe(0);
    }
    expect(run({ mutateCode: 0, gitStatusCode: 0, gitStatusOut: ' M file.ts\n' })).not.toBe(0);
    expect(run({ mutateCode: 0, gitStatusCode: 0, gitStatusOut: '?? extra.ts\n' })).not.toBe(0);
    expect(run({ mutateCode: 0, gitStatusCode: 128, gitStatusOut: '' })).not.toBe(0);
    expect(run({ mutateCode: 1, gitStatusCode: 0, gitStatusOut: '' })).not.toBe(0);
  });
});
