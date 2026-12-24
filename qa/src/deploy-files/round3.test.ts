import { expect, it } from 'vitest';
import { readRepo } from './files';

it('the SOP copies a checked Mac backup as tutor.sqlite and keeps backup history files', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toContain('backup-cli.ts');
  expect(sop).toMatch(/copy that as tutor\.sqlite|as tutor\.sqlite/);
  expect(sop).toMatch(/backup-\*\.sqlite|backup history/i);
});

it('the SOP names git pull, compares running services, and removes temporary restore files', () => {
  const sop = readRepo('docs/SOP-deploy.md');
  expect(sop).toContain('git pull');
  expect(sop).toContain('~/tutor-app');
  expect(sop).toMatch(/list-units|running services/i);
  expect(sop).toMatch(/rm .*\/root\/tutor-restore\.sqlite/);
  expect(sop).toMatch(/deploy is running/i);
});

it('rehearse.sh defines helpers before it calls them', () => {
  const script = readRepo('deploy/rehearse.sh');
  const defined = script.indexOf('install_standin()');
  const called = script.indexOf('\ninstall_standin\n');
  expect(defined).toBeGreaterThan(-1);
  expect(called).toBeGreaterThan(defined);
});
