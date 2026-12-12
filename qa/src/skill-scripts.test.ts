// Integration: the verify-tutor skill's prove.sh and cleanup.sh never stop a process another run owns (T57 X12-14).
// A dummy server stands in for the first run's instance on a spare port; its pid sits in qa/runs/serve-<port>/pid.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..', '..');
const SCRIPTS = join(ROOT, '.claude', 'skills', 'verify-tutor', 'scripts');
let port: string;
let dir: string;
const scratch = () => {
  dir = mkdtempSync(join(tmpdir(), 'qa-script-'));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  spawnSync('git', ['-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'scratch'], { cwd: dir });
  return dir;
};
// A killed child stays a zombie until this process reaps it, and kill -0 still answers for a zombie: ask the port.
const answers = () => spawnSync('curl', ['-fsS', '--max-time', '2', `http://127.0.0.1:${port}/api/health`]).status === 0;
const children: ChildProcess[] = [];
afterEach(() => { children.splice(0).forEach((c) => c.kill('SIGKILL')); if (dir) rmSync(dir, { recursive: true, force: true }); });

const dummyServer = async (): Promise<ChildProcess> => {
  const code = `const server = require('node:http').createServer((q, s) => s.end('{"ok":true}')).listen(0, '127.0.0.1', () => console.log(server.address().port))`;
  const c = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
  children.push(c);
  port = await new Promise<string>((done) => c.stdout?.once('data', (d) => done(String(d).trim())));
  return c;
};
const firstRunOwns = (pid: number) => { const state = join(scratch(), 'qa', 'runs', `serve-${port}`); mkdirSync(state, { recursive: true }); writeFileSync(join(state, 'pid'), `${pid}\n`); };
const script = (name: string, ...args: string[]) =>
  spawnSync('sh', [join(SCRIPTS, name), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, QA_PORT: port }, timeout: 60_000 });

describe('T57 (X12-14): the skill scripts stop only an instance they started', () => {
  it('a second prove.sh on a taken port exits non-zero and leaves the first run\'s server running', async () => {
    const first = await dummyServer();
    firstRunOwns(first.pid as number);
    const r = script('prove.sh');
    expect(r.status).not.toBe(0);
    expect(answers()).toBe(true);
  }, 70_000);

  it('cleanup.sh refuses a pid whose process is not the fake-mode server', async () => {
    const other = await dummyServer();
    firstRunOwns(other.pid as number);
    const r = script('cleanup.sh');
    expect(r.stdout).toMatch(/not the fake-mode server/);
    expect(answers()).toBe(true);
  }, 70_000);
});

describe('T57 C12-10: recovery without tsx', () => {
  it.each([['npm install', 0], ['npm ci', 0], ['npm install && echo more', 2], ['npm ci; echo more', 2]])('%s exits %d', (command, status) => {
    const r = spawnSync('sh', [join(ROOT, 'qa/hooks/claude-pretool.sh')], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: scratch() },
    });
    expect(r.status).toBe(status);
  });
});
