import { afterEach, describe, expect, it, vi } from 'vitest';

const KEYS = ['GITHUB_ACTIONS', 'QA_REUSE', 'QA_WORKERS', 'QA_PORT', 'QA_PORTS', 'TEST_PARALLEL_INDEX'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.resetModules();
});

const loadWith = async (overrides: Partial<Record<(typeof KEYS)[number], string>>) => {
  for (const k of KEYS) delete process.env[k];
  for (const [k, v] of Object.entries(overrides)) if (v !== undefined) process.env[k] = v;
  vi.resetModules();
  return (await import('./playwright.config')).default;
};

describe('playwright worker isolation', () => {
  it('assigns one webServer and baseURL per worker from QA_PORTS and TEST_PARALLEL_INDEX', { meta: { guards: ['R423.5'] } }, async () => {
    const cfg = await loadWith({ QA_PORTS: '9401,9402,9403', TEST_PARALLEL_INDEX: '2' });
    expect(cfg.workers).toBe(3);
    expect(cfg.fullyParallel).toBe(false);
    expect(cfg.use?.baseURL).toBe('http://127.0.0.1:9403');
    expect(cfg.webServer).toEqual([
      expect.objectContaining({ env: { QA_PORT: '9401' }, url: 'http://127.0.0.1:9401/api/health', reuseExistingServer: false }),
      expect.objectContaining({ env: { QA_PORT: '9402' }, url: 'http://127.0.0.1:9402/api/health', reuseExistingServer: false }),
      expect.objectContaining({ env: { QA_PORT: '9403' }, url: 'http://127.0.0.1:9403/api/health', reuseExistingServer: false }),
    ]);
  });

  it('uses two servers on GitHub Actions and one reused server with QA_REUSE=1', async () => {
    const ci = await loadWith({ GITHUB_ACTIONS: 'true', QA_PORTS: '9411,9412', TEST_PARALLEL_INDEX: '1' });
    expect(ci.workers).toBe(2);
    expect(ci.use?.baseURL).toBe('http://127.0.0.1:9412');
    expect(Array.isArray(ci.webServer) ? ci.webServer : []).toHaveLength(2);

    const reuse = await loadWith({ QA_REUSE: '1', QA_PORT: '8844' });
    expect(reuse.workers).toBe(1);
    expect(reuse.webServer).toEqual([expect.objectContaining({ env: { QA_PORT: '8844' }, reuseExistingServer: true })]);
  });

  it('refuses a worker index outside QA_PORTS', async () => {
    await expect(loadWith({ QA_PORTS: '9401,9402,9403', TEST_PARALLEL_INDEX: '3' })).rejects.toThrow();
  });
});
