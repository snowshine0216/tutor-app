import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { ROOT, hasAll, readRepo } from './files';
import '../deploy/test-timeout';

const runInstall = (root: string, domain?: string) =>
  spawnSync('bash', [join(ROOT, 'deploy/install.sh'), ...(domain ? [domain] : [])], {
    encoding: 'utf8', env: { ...process.env, TUTOR_INSTALL_ROOT: root },
  });

it('forces loopback bind and data dir after the env file and sets RestartSec=3', () => {
  const tutor = readRepo('deploy/systemd/tutor.service');
  const phoenix = readRepo('deploy/systemd/phoenix.service');
  expect(tutor).toContain('ExecStart=/usr/bin/env HOST=127.0.0.1 PORT=8787 TUTOR_DATA_DIR=/var/lib/tutor/data NODE_ENV=production TZ=Asia/Singapore');
  expect(tutor).toContain('RestartSec=3');
  expect(phoenix).toContain('PHOENIX_HOST=127.0.0.1');
  expect(phoenix).toContain('PHOENIX_PORT=6006');
  expect(phoenix).toContain('PHOENIX_GRPC_PORT=4319');
  expect(phoenix).toContain('RestartSec=3');
  expect(phoenix).toMatch(/ExecStart=\/usr\/bin\/env .*phoenix serve/);
});

it('install.sh writes Phoenix origin and root URL from the first-install domain', () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-install-domain-'));
  try {
    expect(runInstall(root).status).not.toBe(0);
    expect(runInstall(root, 'example.com').status).toBe(0);
    const env = readFileSync(join(root, 'etc/phoenix/phoenix.env'), 'utf8');
    expect(env).toContain('PHOENIX_CSRF_TRUSTED_ORIGINS=https://phoenix.example.com');
    expect(env).toContain('PHOENIX_ROOT_URL=https://phoenix.example.com');
    expect(existsSync(join(root, 'var/cache/tutor-build'))).toBe(true);
    expect(existsSync(join(root, 'var/lib/tutor-preflight'))).toBe(true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it('install.sh swaps the deployer folder and does not treat a half Phoenix venv as installed', () => {
  const script = readRepo('deploy/install.sh');
  expect(script).toMatch(/deployer\.new|mv .*deployer/);
  expect(script).toMatch(/installed-ok|phoenix.ok/);
});

it('tutor.env.example names the optional DashScope URL and HappyWan workspace', () => {
  expect(hasAll(readRepo('deploy/env/tutor.env.example'), ['DASHSCOPE_BASE_URL', 'HAPPY_WAN_WORKSPACE_ID'])).toEqual([]);
});

it('the SOP clones with https, copies checked backups, and restores with restore-cli', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toContain('git clone https://github.com/snowshine0216/tutor-app.git');
  expect(sop).toContain('restore-cli.ts');
  expect(sop).toMatch(/rsync/);
  expect(sop).toMatch(/must not be used|do not use the Mac/i);
  expect(sop).toMatch(/retry/i);
});

it('install.sh later runs without a domain and rejects a URL as the domain', () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-install-later-'));
  try {
    expect(runInstall(root, 'https://example.com').status).not.toBe(0);
    expect(runInstall(root, 'example.com').status).toBe(0);
    expect(runInstall(root).status).toBe(0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it('install.sh starts the timers before tutor.env exists and leaves tutor stopped', () => {
  const script = readRepo('deploy/install.sh');
  expect(script).toContain('systemctl start phoenix.service tutor-deploy.timer tutor-backup.timer phoenix-backup.timer');
  expect(script).toContain('tutor.service stays stopped until /etc/tutor/tutor.env and a release exist');
});

it('the SOP pauses before a deployer update and resumes only after a fix is merged', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toContain("sudo bash deploy/install.sh '<base-domain>'");
  expect(sop).toMatch(/pause first/i);
  expect(sop).toMatch(/resume only when a fix is merged/i);
  expect(sop).toMatch(/no other service/i);
});

it('rehearse.sh refuses to run outside a disposable container', () => {
  const ran = spawnSync('bash', [join(ROOT, 'deploy/rehearse.sh')], { encoding: 'utf8' });
  expect(ran.status).not.toBe(0);
  expect(`${ran.stderr}${ran.stdout}`).toMatch(/container|TUTOR_REHEARSE/i);
});
