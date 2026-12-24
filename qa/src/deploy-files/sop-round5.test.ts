import { expect, it } from 'vitest';
import { readRepo } from './files';

it('the SOP edits tutor.env on a mode-600 temporary copy before it reaches the server', { meta: { guards: ['R280.2'] } }, () => {
  const section = readRepo('docs/SOP-deploy.md').split('## 3.')[1]?.split('## 4.')[0] ?? '';
  expect(section).toMatch(/mktemp/);
  expect(section).toMatch(/chmod 600/);
  expect(section).toMatch(/TUTOR_PUBLIC_HOST=tutor\.example\.com/);
  expect(section).toMatch(/umask 077/);
  expect(section).not.toMatch(/scp \.env root@<server-ip>:\/etc\/tutor\/tutor\.env/);
  expect(section).toMatch(/rm -f "\$env_copy"/);
});

it('the SOP anchors rsync excludes so set-aside databases are copied', { meta: { guards: ['R281.5'] } }, () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toContain('--exclude /tutor.sqlite');
  expect(sop).toContain("--exclude '/tutor.sqlite-wal'");
  expect(sop).toContain('--exclude /phoenix.sqlite');
  expect(sop).not.toMatch(/--exclude tutor\.sqlite[^-]/);
});

it('the SOP upgrades Phoenix only after a backup and removes installed-ok and venv', { meta: { guards: ['R281.4'] } }, () => {
  const section = readRepo('docs/SOP-deploy.md').split('## 16.')[1]?.split('## 17.')[0] ?? '';
  expect(section).toMatch(/backup-cli\.ts \/var\/lib\/phoenix\/phoenix\.sqlite/);
  expect(section.indexOf('backup-cli.ts')).toBeLessThan(section.indexOf('installed-ok'));
  expect(section).toContain('/opt/phoenix/installed-ok');
  expect(section).toContain('/opt/phoenix/venv');
});
