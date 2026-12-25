import { expect, it } from 'vitest';
import { readRepo } from './files';

const sopSection = (from: string, to: string): string => {
  const text = readRepo('docs/SOP-deploy.md');
  return text.slice(text.indexOf(from), text.indexOf(to));
};

it('SOP section 14 turns tracing on and off safely without passing the key as a CLI arg', () => {
  const s14 = sopSection('## 14.', '## 15.');
  expect(s14).toContain('PHOENIX_URL=http://127.0.0.1:6006');
  expect(s14).toContain('PHOENIX_PROJECT=tutor-prod');
  expect(s14).toContain('PHOENIX_API_KEY');
  expect(s14).toContain('/etc/tutor/tutor.env');
  expect(s14).toContain('systemctl restart tutor');
  expect(s14).toContain('/api/trace/status');
  expect([...s14.matchAll(/curl -fsS --retry 15 --retry-delay 1 --retry-connrefused http:\/\/127\.0\.0\.1:8787\/api\/trace\/status/g)]).toHaveLength(2);
  expect(s14).toMatch(/ends a live voice chat/i);
  expect(s14).toMatch(/refuses to start/i);
  expect(s14).toMatch(/turn tracing off/i);
  expect(s14).not.toMatch(/PHOENIX_API_KEY=\$\{?\w/);
});

it('SOP section 15 sets 30-day retention, Sunday / daily schedule and 14-day backup notice', () => {
  const s15 = sopSection('## 15.', '## 16.');
  expect(s15).toContain('30 days');
  expect(s15).toContain('00:00 UTC');
  expect(s15).toContain('0 0 * * *');
  expect(s15).toContain('/var/backups/tutor');
  expect(s15).toContain('/var/backups/phoenix');
  expect(s15).toContain('14 days');
});

it('both env example files list the three PHOENIX_* settings commented out and empty', () => {
  for (const file of ['.env.example', 'deploy/env/tutor.env.example']) {
    const text = readRepo(file);
    expect(text).toContain('# PHOENIX_URL=');
    expect(text).toContain('# PHOENIX_API_KEY=');
    expect(text).toContain('# PHOENIX_PROJECT=');
    expect(text).not.toMatch(/^PHOENIX_(URL|API_KEY|PROJECT)=/m);
  }
});

it('D17 in docs/SPEC.md allows self-hosted Phoenix while still rejecting third-party services', () => {
  const spec = readRepo('docs/SPEC.md');
  const d17 = spec.split('\n').find((line) => line.startsWith('| D17 |')) ?? '';
  expect(d17).toMatch(/self-hosted Phoenix.*allowed/i);
  expect(d17).toMatch(/third-party hosted/i);
});
