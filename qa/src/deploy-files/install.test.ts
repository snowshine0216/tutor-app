import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { ROOT, readRepo } from './files';
import '../deploy/test-timeout';

const OTHER = /daybook|xray|cloudflared|sshd/i;

const put = (root: string, rel: string, text: string): void => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};

const runInstall = (root: string) =>
  spawnSync('bash', [join(ROOT, 'deploy/install.sh'), 'example.test'], {
    encoding: 'utf8', env: { ...process.env, TUTOR_INSTALL_ROOT: root },
  });

const putTestKey = (root: string): Buffer => {
  const key = join(root, 'etc/tutor/deploy_key');
  expect(spawnSync('ssh-keygen', ['-t', 'ed25519', '-f', key, '-N', '']).status).toBe(0);
  return readFileSync(key);
};

const keptPhoenix = 'PHOENIX_SECRET=fixture-secret\nPHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=fixture-password\n';

it('install.sh names no other service', () => {
  expect(readRepo('deploy/install.sh')).not.toMatch(OTHER);
});

it('install.sh refuses to overwrite env, key, secret and data', () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-install-'));
  try {
    put(root, 'etc/tutor/tutor.env', 'KEEP_TUTOR_ENV\n');
    const originalKey = putTestKey(root);
    put(root, 'etc/phoenix/phoenix.env', keptPhoenix);
    put(root, 'var/lib/tutor/data/keep.txt', 'KEEP_TUTOR_DATA\n');
    put(root, 'var/lib/phoenix/keep.txt', 'KEEP_PHOENIX_DATA\n');
    const ran = runInstall(root);
    expect(ran.status).toBe(0);
    expect(readFileSync(join(root, 'etc/tutor/tutor.env'), 'utf8')).toBe('KEEP_TUTOR_ENV\n');
    expect(readFileSync(join(root, 'etc/tutor/deploy_key'))).toEqual(originalKey);
    expect(readFileSync(join(root, 'etc/phoenix/phoenix.env'), 'utf8')).toBe(keptPhoenix);
    expect(readFileSync(join(root, 'var/lib/tutor/data/keep.txt'), 'utf8')).toBe('KEEP_TUTOR_DATA\n');
    expect(readFileSync(join(root, 'var/lib/phoenix/keep.txt'), 'utf8')).toBe('KEEP_PHOENIX_DATA\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
