import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, it, vi } from 'vitest';

// These tests spawn the CLI or git child processes; a loaded CI runner needs far more than the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

it('T58 regenerates from tracked evidence and Git without the ignored runs or private step output', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'qa-scorecard-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  };
  const cli = (...args: string[]) => spawnSync(resolve(__dirname, '../../node_modules/.bin/tsx'),
    [resolve(__dirname, 'scorecard-cli.ts'), ...args], { cwd, encoding: 'utf8' });
  const read = (path: string) => readFileSync(join(cwd, path), 'utf8');
  try {
    git('init', '-q');
    git('config', 'user.name', 'QA');
    git('config', 'user.email', 'qa@example.invalid');
    put('qa/evidence/T42.yaml', 'task: T42\nacs: [{kind: review, evidence: ["review: qa/reviews/example.md", "review: qa/reviews/example.md"]}]');
    put('qa/reviews/example.md', '## Findings\n| 1 | P1 | issue |\n');
    put('tasks/todo-qa.md', '- [x] **T42 Evidence gate**');
    git('add', '.');
    git('commit', '-qm', 'feat: T42 gate');
    const sha = git('rev-parse', 'HEAD');
    put(`qa/runs/20261211-111111-${sha.slice(0, 7)}/report.json`, JSON.stringify({
      sha, ok: false, dirty: false, startedAt: '2026-12-11T11:11:11.000Z', steps: [{ output: 'PRIVATE' }],
    }));
    put('qa/runs/selftest/report.json', 'not a normal verify');
    git('commit', '--allow-empty', '-qm', 'fix: T42 escape: regression');
    const collected = cli('--collect');
    expect(collected.status, collected.stderr).toBe(0);
    const md = read('docs/qa/scorecard.md');
    expect(md).toContain('Evidence gate | Fail | `' + sha.slice(0, 7) + '` | 1 | 1 |');
    expect(read('qa/evidence/scorecard/first-runs.json') + md).not.toContain('PRIVATE');
    rmSync(join(cwd, 'qa/runs'), { recursive: true });
    expect(cli('--check').status).toBe(0);
    put('docs/qa/scorecard.md', 'stale');
    expect(cli('--check').status).toBe(1);
    expect(read('docs/qa/scorecard.md')).toBe('stale');
    expect(cli().status).toBe(0);
    expect(read('docs/qa/scorecard.md')).toBe(md);
    expect(cli('--unknown').status).toBe(2);
    put('qa/evidence/scorecard/first-runs.json', JSON.stringify({ T42: { sha, ok: 'false', startedAt: 'bad' } }));
    expect(cli().status).toBe(1);
    expect(read('docs/qa/scorecard.md')).toBe(md);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}, 30000);
