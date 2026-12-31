// Playwright drives the real built app on the fake-mode server (QD2): installed Chrome (no browser download), the
// child's iPad viewport, and a screenshot per step, a video and a trace per journey in qa/runs/<time>-<sha>-e2e/.
// Run it: npm run verify:e2e [-- --grep J1 --headed]. The run folder is git-ignored and outlives the server.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { runDirName } from '../src/report';

const QA = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.QA_PORT ?? 8788);
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
// Set once in the runner process; workers inherit it, so every worker writes into the same run folder.
process.env.QA_E2E_OUT ??= join(QA, 'runs', `${runDirName(new Date().toISOString(), sha)}-e2e`);
const out = process.env.QA_E2E_OUT;

export default defineConfig({
  testDir: 'journeys',
  outputDir: join(out, 'journeys'),
  fullyParallel: false,
  forbidOnly: true, // a focused journey must fail the run, not shrink it (P2 review #2)
  globalSetup: './global-setup.ts', // the server must be the seeded fake instance, reused or not (T57)
  workers: 1,
  retries: process.env.GITHUB_ACTIONS === 'true' ? 1 : 0,
  timeout: 60_000,
  reporter: [['list'], ['./visited-pages.ts'], ['json', { outputFile: join(out, 'e2e.json') }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    viewport: { width: 820, height: 1180 }, // iPad, the child's device
    video: { mode: 'on', size: { width: 820, height: 1180 } },
    trace: 'on',
    screenshot: 'on',
    locale: 'zh-CN',
  },
  webServer: {
    command: 'npx tsx e2e/server.ts',
    cwd: QA,
    env: { QA_PORT: String(PORT) },
    url: `http://127.0.0.1:${PORT}/api/health`,
    // QA_REUSE=1 drives an instance the verify-tutor skill launched (run its doctor.sh first); otherwise boot a fresh one.
    reuseExistingServer: process.env.QA_REUSE === '1',
    timeout: 30_000,
  },
});
