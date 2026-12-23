import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanRun, cli } from './check-cli-fixture';
import { cleanupTempDirs } from './check-repo-fixture';

// These tests spawn the CLI or git child processes; a loaded CI runner needs far more than the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

afterEach(cleanupTempDirs);

const probe = (a: Record<string, unknown>) => ({
  ...a,
  capabilities: [...(a.capabilities as object[]), {
    id: 'probe', paths: ['qa/example.ts'],
    behaviors: [{ id: 'probe.replay', class: 'replay', assertions: ['offline'] }],
  }],
});

describe('a named witness is satisfied by a test row only, never by a native step', () => {
  it('does not credit a replay obligation named offline from the native offline step', { meta: { guards: ['R179.1'] } }, () => {
    const { repo, args } = cleanRun({ adapter: probe });
    const r = cli('check-cli.ts', [...args, '--json'], repo);
    expect(r.stdout).not.toMatch(/"completed":\s*\[[^\]]*"replay"/);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toMatch(/offline/);
  });
});
