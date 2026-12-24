import { expect, it } from 'vitest';
import { readRepo } from './files';

const CURL = 'curl -fsSL --retry 5 --retry-all-errors --connect-timeout 15';

it('install.sh retries both downloads and leaves nothing installed after a failure', () => {
  const script = `${readRepo('deploy/install.sh')}\n${readRepo('deploy/install-lib.sh')}`;
  expect(script).toContain(CURL);
  expect([...readRepo('deploy/install.sh').matchAll(/fetch_checked /g)]).toHaveLength(2);
  expect(readRepo('deploy/install.sh')).toContain('UV_HTTP_TIMEOUT=120');
  expect(script).toMatch(/download failed/);
  expect(script).toMatch(/rm -rf "\$tmp"/);
});

it('the SOP copies a Mac backup from a mktemp folder and deletes it after the server has the data', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toMatch(/main checkout/i);
  expect(sop).toContain('mktemp -d');
  expect(sop).not.toContain('/tmp/tutor-mac-backup');
  expect(sop).toMatch(/rm -rf "\$backup_dir"|rm -rf "\$\{backup_dir\}"/);
});

it('the SOP updates the deployer in one server block with git pull --ff-only', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  const section = sop.slice(sop.indexOf('## 8.'), sop.indexOf('## 9.'));
  expect(section).toContain('ssh root@<server-ip>');
  expect(section).toContain('cd ~/tutor-app');
  expect(section).toContain('git pull --ff-only');
  expect(section).toContain('bash deploy/install.sh');
  expect(section).not.toMatch(/sudo bash deploy\/install\.sh/);
});

it('the SOP states Phoenix keeps 90 days on Sundays and names the daily cap changes', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toMatch(/Sunday/i);
  expect(sop).toMatch(/90 days/);
  expect(sop).toMatch(/daily/i);
  expect(sop).toContain('20,000');
});

it('the SOP saves running services before install and diffs that list later', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  const list = 'systemctl list-units --type=service --state=running --no-pager --plain --no-legend';
  expect(sop).toContain(list);
  expect(sop).toMatch(/tutor-services-before/);
  expect(sop).toMatch(/diff /);
  expect(sop).toMatch(/only tutor and phoenix/i);
});
