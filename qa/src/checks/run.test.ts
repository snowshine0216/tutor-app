import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupTempDirs, git, makeTempDir } from '../check-repo-fixture';
import { repoRoot } from './repo-files';

const root = repoRoot(fileURLToPath(new URL('.', import.meta.url)));
const RUN = join(root, 'qa/src/checks/run.ts');
const TSX = join(root, 'node_modules/.bin/tsx');
const nodeArgs = () => ['--import', import.meta.resolve('tsx'), RUN];
const BASELINE_ROWS = Array.from({ length: 3000 }, (_, i) => `qa/f${i}.ts :: longFn${i} :: function-lines :: 25`).join('\n') + '\n';
const OPTIONS = { timeout: 30_000 };

let repo = '';
let env: NodeJS.ProcessEnv = {};

const put = (path: string, text: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
};

const drainSlowly = (stream: NodeJS.ReadableStream, chunks: Buffer[]) => {
  stream.on('data', (chunk: Buffer) => {
    chunks.push(chunk);
    stream.pause();
    setTimeout(() => stream.resume(), 5);
  });
};

const runSlowly = (delayMs: number) => new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
  const child = spawn(TSX, [RUN], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  let started = false;
  const start = () => { if (!started) { started = true; drainSlowly(child.stdout, out); } };
  const timer = setTimeout(start, delayMs);
  child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
  child.on('error', reject);
  child.once('exit', start);
  child.on('close', (code) => {
    clearTimeout(timer);
    resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
  });
});

const runWithStdout = (command: string, args: string[], stdout: 'ignore' | number) =>
  new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, { cwd: repo, env, stdio: ['ignore', stdout, 'pipe'] });
    let stderr = '';
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stderr }));
  });

// The long-output test verifies that this fixture writes >200 KB in both repo states.
const closeEarly = () => runWithStdout('bash', [
  '-c', '"$0" "$@" | head -c 1 > /dev/null; exit ${PIPESTATUS[0]}', process.execPath, ...nodeArgs(),
], 'ignore');

const expectReadOnlyStdoutFailure = async () => {
  const fd = openSync('/dev/null', 'r');
  try {
    const result = await runWithStdout(process.execPath, nodeArgs(), fd);
    expect(result.stderr).toContain('EBADF');
    expect(result.code, result.stderr).toBeGreaterThan(0);
  } finally {
    closeSync(fd);
  }
};

beforeAll(() => {
  repo = makeTempDir('qa-run-output-');
  env = { PATH: process.env.PATH, HOME: makeTempDir('qa-run-output-home-'), GIT_CONFIG_NOSYSTEM: '1' };
  git(repo, env, ['init', '-q', '-b', 'main']);
  [['user.email', 'qa@example.invalid'], ['user.name', 'qa'], ['commit.gpgsign', 'false']]
    .forEach(([k, v]) => git(repo, env, ['config', k!, v!]));
  put('qa/code-limits.txt', BASELINE_ROWS);
  put('qa/unused-exports.txt', '');
  git(repo, env, ['add', '-A']);
  git(repo, env, ['commit', '-q', '-m', 'base']);
  const base = git(repo, env, ['rev-parse', 'HEAD']).trim();
  git(repo, env, ['update-ref', 'refs/remotes/origin/main', base]);
}, OPTIONS.timeout);

afterAll(cleanupTempDirs);

describe('verify:checks flushes long output before exiting', () => {
  it('keeps the final line and exit code for clean and failing repos', { meta: { guards: ['R296.6'] }, ...OPTIONS }, async () => {
    const clean = await runSlowly(500);
    expect(clean.stdout.length, clean.stderr).toBeGreaterThan(200_000);
    expect(clean.stdout.trimEnd().split('\n').at(-1), clean.stderr).toMatch(/^verify:checks — .*: clean$/);
    expect(clean.code, clean.stderr).toBe(0);

    put('web/bad.ts', 'export const key = process.env.OPENAI_API_KEY;\n');
    try {
      const failing = await runSlowly(500);
      expect(failing.stdout.length, failing.stderr).toBeGreaterThan(200_000);
      expect(failing.stdout.trimEnd().split('\n').at(-1), failing.stderr).toMatch(/^verify:checks — .*: \d+ finding\(s\)$/);
      expect(failing.code, failing.stderr).toBe(1);
    } finally {
      rmSync(join(repo, 'web/bad.ts'), { force: true });
    }
  });
});

it('keeps the check exit code when stdout closes early', { meta: { guards: ['R297.2'] }, ...OPTIONS }, async () => {
  const clean = await closeEarly();
  expect(clean.stderr).not.toContain('EPIPE');
  expect(clean.code, clean.stderr).toBe(0);
  await expectReadOnlyStdoutFailure();

  put('web/bad.ts', 'export const key = process.env.OPENAI_API_KEY;\n');
  try {
    const failing = await closeEarly();
    expect(failing.stderr).not.toContain('EPIPE');
    expect(failing.code, failing.stderr).toBe(1);
  } finally {
    rmSync(join(repo, 'web/bad.ts'), { force: true });
  }
});
