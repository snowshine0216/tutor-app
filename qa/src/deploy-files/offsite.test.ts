import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

const UNIT_HARDENING = [
  'Type=oneshot', 'StartLimitIntervalSec=', 'StartLimitBurst=',
  'UMask=0077', 'PrivateTmp=true', 'ProtectHome=true', 'NoNewPrivileges=true', 'ProtectSystem=strict',
];

const makeAgeFixture = (dir: string) => {
  mkdirSync(join(dir, 'pkg', 'age'), { recursive: true });
  writeFileSync(join(dir, 'pkg', 'age', 'age'), '#!/bin/sh\necho age-1.4.0\n', { mode: 0o755 });
  const tgz = join(dir, 'age-test.tar.gz');
  expect(spawnSync('tar', ['-czf', tgz, '-C', join(dir, 'pkg'), 'age/age']).status).toBe(0);
  const sha = spawnSync('shasum', ['-a', '256', tgz], { encoding: 'utf8' }).stdout.trim().split(/\s+/)[0]!;
  writeFileSync(join(dir, 'curl'), `#!/bin/sh\nout=""\nwhile [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi; done\ncp ${JSON.stringify(tgz)} "$out"\n`, { mode: 0o755 });
  return sha;
};

const runAgeArchive = (dir: string, dest: string, sha: string, extraEnv?: Record<string, string>) =>
  spawnSync('bash', ['-c', `set -eu; . ${JSON.stringify(join(ROOT, 'deploy/install-lib.sh'))}; install_age_archive ${JSON.stringify(dest)} 1.4.0 age-test.tar.gz ${sha}`], {
    encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, ...extraEnv },
  });

const checkUnitsAndDirs = (root: string): void => {
  expect(existsSync(join(root, 'etc/tutor/offsite.env'))).toBe(false);
  expect([statSync(join(root, 'opt/tutor/age')).mode & 0o777, statSync(join(root, 'var/lib/tutor-offsite')).mode & 0o777, statSync(join(root, 'var/lib/tutor-offsite/stage')).mode & 0o777])
    .toEqual([0o755, 0o755, 0o700]);
  for (const unit of ['tutor-offsite-db.service', 'tutor-offsite-db.timer', 'tutor-offsite-photos.service', 'tutor-offsite-photos.timer']) {
    expect(existsSync(join(root, 'etc/systemd/system', unit))).toBe(true);
  }
};

it('INSTALL: pins age 1.4.0 linux-amd64 with official SHA-256 and provides empty env template', () => {
  expect(hasAll(readRepo('deploy/pins'), [
    'AGE_VERSION=1.4.0', 'AGE_FILE=age-v1.4.0-linux-amd64.tar.gz',
    'AGE_SHA256=63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd',
  ])).toEqual([]);
  const example = readRepo('deploy/env/offsite.env.example');
  expect(hasAll(example, ['OFFSITE_ENDPOINT=', 'OFFSITE_BUCKET=', 'OFFSITE_KEY_ID=', 'OFFSITE_KEY_SECRET=', 'OFFSITE_RECIPIENT='])).toEqual([]);
  expect(example).not.toMatch(/^[^#]*AGE-SECRET-KEY-/m);
});

it('INSTALL: offsite units have hardening, timers, exact ReadWritePaths and no EnvironmentFile', () => {
  const dbSvc = readRepo('deploy/systemd/tutor-offsite-db.service');
  const phSvc = readRepo('deploy/systemd/tutor-offsite-photos.service');
  expect(hasAll(dbSvc, [...UNIT_HARDENING, 'ExecStart=/opt/tutor/node/bin/node /opt/tutor/deployer/src/offsite-cli.ts database', 'ReadWritePaths=/var/lib/tutor-offsite /var/lib/tutor/data'])).toEqual([]);
  expect(hasAll(phSvc, [...UNIT_HARDENING, 'After=tutor-offsite-db.service', 'ExecStart=/opt/tutor/node/bin/node /opt/tutor/deployer/src/offsite-cli.ts photos', 'ReadWritePaths=/var/lib/tutor-offsite'])).toEqual([]);
  expect(phSvc).not.toMatch(/^(Requires|Wants)=.*tutor-offsite-db/m);
  expect(dbSvc + phSvc).not.toContain('EnvironmentFile=');
  expect(hasAll(readRepo('deploy/systemd/tutor-offsite-db.timer'), ['OnCalendar=*-*-* 03:45:00 Asia/Singapore', 'Persistent=true', 'Unit=tutor-offsite-db.service'])).toEqual([]);
  expect(hasAll(readRepo('deploy/systemd/tutor-offsite-photos.timer'), ['OnCalendar=Sun *-*-* 04:15:00 Asia/Singapore', 'Persistent=true', 'Unit=tutor-offsite-photos.service'])).toEqual([]);
  expect(readRepo('deploy/systemd/tutor.service')).toContain('Environment=TUTOR_OFFSITE_STATUS=/var/lib/tutor-offsite/status.json');
});

it('INSTALL: install.sh is repeatable, creates offsite dirs, never touches offsite.env and starts new timers', () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-offsite-install-'));
  try {
    expect(runInstall(root, 'sample.test').status).toBe(0);
    checkUnitsAndDirs(root);
    writeFileSync(join(root, 'etc/tutor/offsite.env'), 'KEEP_OFFSITE_ENV\n', { mode: 0o600 });
    chmodSync(join(root, 'etc/tutor/offsite.env'), 0o600);
    const second = runInstall(root);
    expect([second.status, (second.stdout + second.stderr).includes('KEEP_OFFSITE_ENV'), readFileSync(join(root, 'etc/tutor/offsite.env'), 'utf8'), statSync(join(root, 'etc/tutor/offsite.env')).mode & 0o777])
      .toEqual([0, false, 'KEEP_OFFSITE_ENV\n', 0o600]);
    expect(statSync(join(ROOT, 'deploy/env/offsite.env.example')).mode & 0o777).toBe(0o644);
    expect(readRepo('deploy/install.sh')).toMatch(/^install_age$/m);
    expect(hasAll(readRepo('deploy/install.sh'), ['systemctl enable tutor-offsite-db.timer tutor-offsite-photos.timer', 'systemctl start tutor-offsite-db.timer tutor-offsite-photos.timer'])).toEqual([]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it('RESTORE: SOP documents offsite setup, manual run, checking, restore and 90/35 retention', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  const s15 = sop.slice(sop.indexOf('## 15.'), sop.indexOf('## 16.'));
  const s18 = sop.slice(sop.indexOf('## 18.'));
  expect(sop.slice(sop.indexOf('## 11.'), sop.indexOf('## 12.'))).toContain('tutor-offserver');
  expect(hasAll(s15, ['90 days', '35 days'])).toEqual([]);
  expect(hasAll(s18, [
    'age-keygen', 'two places', '/etc/tutor/offsite.env', 'section 8', 'systemctl restart tutor',
    'http://127.0.0.1:8787/api/offsite/status', 'offsite-cli.ts database', 'offsite-cli.ts photos',
    'offsite-check.ts', 'restore-cli.ts', 'age -d', 'gunzip', 'tar -x', 'figures/',
    'rsync -rt --omit-dir-times',
  ])).toEqual([]);
  const [envAt, restartAt, checkAt] = [s18.indexOf('mv "$stage" /etc/tutor/offsite.env'), s18.indexOf('systemctl restart tutor'), s18.indexOf('/api/offsite/status')];
  expect(envAt > 0 && restartAt > envAt && checkAt > restartAt).toBe(true);
  expect(s18).toMatch(/rc=\$\?[\s\S]*chown -Rh tutor:tutor \/var\/lib\/tutor\/data && chmod 700 \/var\/lib\/tutor\/data' \|\| rc=\$\?[\s\S]*if \[ "\$rc" -ne 0 \]/);
  expect(s18).toMatch(/delete the opened/i);
  expect(s18.replaceAll('127.0.0.1', '')).not.toMatch(/\/Users\/|\/home\/[a-z]|\b(?:\d{1,3}\.){3}\d{1,3}\b/);
});

it('INSTALL: install_age_archive verifies SHA-256, extracts age/age mode 0755, and cleans up on mismatch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-age-archive-'));
  try {
    const sha = makeAgeFixture(dir);
    const dest = join(dir, 'out-age');
    const bad = runAgeArchive(dir, dest, 'deadbeef');
    expect([bad.status !== 0, /SHA-256 mismatch/.test(bad.stderr), existsSync(dest)]).toEqual([true, true, false]);
    const ok = runAgeArchive(dir, dest, sha, { TUTOR_INSTALL_ROOT: dir });
    expect(ok.status, ok.stderr).toBe(0);
    expect(statSync(dest).mode & 0o777).toBe(0o755);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
