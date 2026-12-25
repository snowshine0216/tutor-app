// J1 stream-read: proves against the real fake server (no /api/speak mock) that a held clip starts
// playing (正在朗读…) before the HTTP response finishes, and returns to idle after release and drain.
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';

const QA = fileURLToPath(new URL('../..', import.meta.url));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freePort = (): Promise<number> => new Promise((ok, fail) => {
  const probe = createServer();
  probe.once('error', fail);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address() as { port: number }; probe.close(() => ok(port)); });
});

const waitHealthy = async (url: string, until: number, child: ChildProcess) => {
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`stream server exited early (${child.exitCode})`);
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) return;
    await wait(100);
  }
  throw new Error(`stream server did not come up at ${url}`);
};

const stopServer = async (child: ChildProcess) => {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 3_000);
  await new Promise<void>((ok) => child.once('exit', () => ok()));
  clearTimeout(timer);
};

const openQuestion = async (page: Page, base: string) => {
  await page.goto(`${base}/read`);
  await pickPhoto(page, 'sheet-7.png');
  await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
};

const drive = async (page: Page, info: TestInfo, base: string) => {
  let requestFinished = false;
  page.on('requestfinished', (r) => { if (r.url().endsWith('/api/speak')) requestFinished = true; });
  await openQuestion(page, base);
  await step(page, info, 1, 'playing-before-complete', async () => {
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect(page.getByRole('button', { name: '正在朗读…', exact: true })).toBeDisabled();
    const status = await (await page.request.get(`${base}/__qa/stream/status`)).json() as { held: boolean; finished: boolean };
    expect(status).toEqual({ held: true, finished: false });
    expect(requestFinished).toBe(false);
  });
  await step(page, info, 2, 'idle-after-end', async () => {
    await page.request.post(`${base}/__qa/stream/release`);
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled({ timeout: 5_000 });
    expect(requestFinished).toBe(true);
  });
};

export const streamRead = async (page: Page, info: TestInfo) => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['--import', 'tsx', 'e2e/stream-server.ts', String(port)], { cwd: QA, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr?.on('data', (d) => { stderr += String(d); });
  try {
    await waitHealthy(base, Date.now() + 30_000, child).catch((e) => { throw new Error(`${(e as Error).message}: ${stderr}`); });
    const errors = consoleErrors(page);
    await drive(page, info, base);
    expect(errors).toEqual([]);
  } finally { await stopServer(child); }
};
