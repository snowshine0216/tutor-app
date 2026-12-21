// Spec-side handle on the private figure server (figure-server.ts): a child process on its own port and a scratch data folder
// it can be stopped and started again on, so the journey can check that figures survive a restart. No backend import here:
// the Playwright process only spawns, waits for /api/health and signals.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type FigureWorld = { url: string; dataDir: string; restart: () => Promise<void>; close: () => Promise<void> };

const QA = fileURLToPath(new URL('..', import.meta.url));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const healthy = async (url: string, until: number): Promise<void> => {
  while (Date.now() < until) {
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) return;
    await wait(150);
  }
  throw new Error(`figure server did not come up at ${url}`);
};

const exited = (child: ChildProcess) => new Promise<void>((ok) => { if (child.exitCode !== null) ok(); else child.once('exit', () => ok()); });

export const startFigureWorld = async (port: number): Promise<FigureWorld> => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-figure-journey-'));
  const url = `http://127.0.0.1:${port}`;
  const launch = async (): Promise<ChildProcess> => {
    // node directly (not npx), so SIGTERM reaches the server itself and it closes its database
    const child = spawn(process.execPath, ['--import', 'tsx', 'e2e/figure-server.ts', String(port), dataDir], { cwd: QA, stdio: 'ignore' });
    await healthy(url, Date.now() + 30_000);
    return child;
  };
  let child = await launch();
  const stop = async () => { child.kill('SIGTERM'); await exited(child); };
  return {
    url, dataDir,
    restart: async () => { await stop(); child = await launch(); },
    close: async () => { await stop(); rmSync(dataDir, { recursive: true, force: true }); },
  };
};
