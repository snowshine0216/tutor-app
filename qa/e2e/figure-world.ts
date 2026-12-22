// Spec-side handle on the private figure server (figure-server.ts): a child process on its own port and a scratch data folder
// it can be stopped and started again on, so the journey can check that figures survive a restart. No backend import here:
// the Playwright process only spawns, waits for /api/health and signals.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type FigureWorld = { url: string; dataDir: string; restart: () => Promise<void>; close: () => Promise<void> };

const QA = fileURLToPath(new URL('..', import.meta.url));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const healthy = async (url: string, until: number, child: ChildProcess): Promise<void> => {
  while (Date.now() < until) {
    if (isGone(child)) throw new Error(`figure server exited early (code ${child.exitCode}, signal ${child.signalCode}) before ${url} was ready`);
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) return;
    await wait(150);
  }
  throw new Error(`figure server did not come up at ${url}`);
};

const isGone = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;
const exited = (child: ChildProcess) => new Promise<void>((ok) => { if (isGone(child)) ok(); else child.once('exit', () => ok()); });

// SIGTERM first (the server closes its database); a browser's keep-alive connection can hold a graceful close open,
// so after a bounded wait the child (which this harness spawned, never any other process) is killed outright.
const stopChild = async (child: ChildProcess): Promise<void> => {
  if (isGone(child)) return;
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 3_000);
  await exited(child);
  clearTimeout(timer);
};

// An OS-assigned free port (QA_FIGURE_PORT overrides), so a fixed port in TIME_WAIT or taken by another process cannot stall a start.
const freePort = (): Promise<number> => new Promise((ok, fail) => {
  const probe = createServer();
  probe.once('error', fail);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address() as { port: number }; probe.close(() => ok(port)); });
});

// figures: the FIGURES_ENABLED state of the spawned server, always explicit (off is the production default).
export type WorldOptions = { figures: boolean; port?: number };

export const startFigureWorld = async ({ figures, port: preferred }: WorldOptions): Promise<FigureWorld> => {
  const port = preferred ?? await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-figure-journey-'));
  const url = `http://127.0.0.1:${port}`;
  const launch = async (): Promise<ChildProcess> => {
    // node directly (not npx), so SIGTERM reaches the server itself and it closes its database
    const child = spawn(process.execPath, ['--import', 'tsx', 'e2e/figure-server.ts', String(port), dataDir],
      { cwd: QA, stdio: 'ignore', env: { ...process.env, FIGURES_ENABLED: figures ? '1' : '0' } });
    try { await healthy(url, Date.now() + 30_000, child); } catch (e) { await stopChild(child); throw e; }
    return child;
  };
  let child = await launch();
  const stop = () => stopChild(child);
  return {
    url, dataDir,
    restart: async () => { await stop(); child = await launch(); },
    close: async () => { await stop(); rmSync(dataDir, { recursive: true, force: true }); },
  };
};
