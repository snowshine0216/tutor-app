import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT, readRepo } from './files';
import '../deploy/test-timeout';

const install = (root: string, domain?: string) => spawnSync('/bin/bash', [
  join(ROOT, 'deploy/install.sh'), ...(domain === undefined ? [] : [domain]),
], { encoding: 'utf8', env: { ...process.env, TUTOR_INSTALL_ROOT: root } });

const withRoot = (test: (root: string) => void): void => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-safe-install-'));
  try { test(root); } finally { rmSync(root, { recursive: true, force: true }); }
};

const checkInstallerDomains = (root: string): void => {
  for (const value of ['<base-domain>', 'https://sample.test', '-bad.sample.test', 'bad-.sample.test']) {
    expect(install(root, value).stderr).toMatch(/invalid base domain/);
    expect(existsSync(join(root, 'opt'))).toBe(false);
  }
  expect(install(root, 'sample.test').status).toBe(0);
  const location = join(root, 'etc/phoenix/phoenix.env');
  const inode = statSync(location).ino;
  expect(install(root, 'other.test').stderr).toMatch(/differs from the existing Phoenix domain/i);
  expect(statSync(location).ino).toBe(inode);
  expect(install(root).status).toBe(0);
};

const checkUnreplacedHost = (root: string, sop: string): void => {
  const block = [...sop.matchAll(/```bash\n([\s\S]*?)```/g)].find((match) => match[1]!.includes('TUTOR_PUBLIC_HOST'))![1]!;
  const seen = join(root, 'called');
  for (const cmd of ['ssh', 'mktemp']) writeFileSync(join(root, cmd), `#!/bin/bash\n: > ${JSON.stringify(seen)}\nexit 90\n`, { mode: 0o700 });
  const run = spawnSync('/bin/bash', ['-c', block.replaceAll('<server-ip>', 'example.test')], {
    cwd: root, env: { PATH: root }, encoding: 'utf8',
  });
  expect(run.status).toBe(1);
  expect(run.stderr).toMatch(/replace.*base-domain/i);
  expect(existsSync(seen)).toBe(false);
};

it('requires a real base-domain substitution before local or server install steps', { meta: { guards: ['R295.1'] } }, () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop.split('\n')[2]).toMatch(/<server-ip>.*<family-email>.*<base-domain>.*replace/i);
  expect(sop).not.toContain('example.com');
  expect(sop).toContain('tutor.<base-domain>');
  expect(sop).toContain('phoenix.<base-domain>');
  withRoot((root) => checkUnreplacedHost(root, sop));
  withRoot(checkInstallerDomains);
});

it('publishes installer secrets atomically and refuses incomplete Phoenix settings', { meta: { guards: ['R295.8'] } }, () => {
  withRoot((root) => {
    expect(install(root, 'sample.test').status).toBe(0);
    for (const path of ['etc/tutor/deploy_key', 'etc/phoenix/phoenix.env']) {
      expect(statSync(join(root, path)).mode & 0o777).toBe(0o600);
    }
    const env = join(root, 'etc/phoenix/phoenix.env');
    for (const partial of ['', 'PHOENIX_SECRET=fixture-secret\n', 'PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=fixture-password\n']) {
      writeFileSync(env, partial);
      expect(install(root).stderr).toMatch(/incomplete Phoenix configuration/i);
      expect(statSync(env).size).toBe(Buffer.byteLength(partial));
    }
  });
  const script = readRepo('deploy/install.sh');
  expect(script).toMatch(/install_phoenix_env\(\) \([\s\S]*?umask 077[\s\S]*?mktemp[\s\S]*?mv/);
  expect(script).toMatch(/install_deploy_key\(\) \([\s\S]*?umask 077[\s\S]*?mktemp[\s\S]*?mv/);
});

it('keeps generated Vitest results out of the repository', { meta: { guards: ['R295.5'] } }, () => {
  expect(readRepo('.gitignore').split('\n')).toContain('qa/.vitest/');
  expect(existsSync(join(ROOT, 'qa/.vitest/json/output.json'))).toBe(false);
});
