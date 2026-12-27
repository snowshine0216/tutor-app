// J9 trace export helpers: spawns trace-export-server.ts so Playwright never imports backend modules directly.
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

type ServerCmd = 'down' | 'up' | 'add' | 'voice' | 'retry' | 'single';
export type TraceRun = { page: Page; url: string; send: (cmd: ServerCmd) => void };

const QA = fileURLToPath(new URL('..', import.meta.url));
const waitReady = (child: ChildProcess): Promise<string> => new Promise((resolve, reject) => {
  const rl = createInterface({ input: child.stdout! });
  const timer = setTimeout(() => reject(new Error('trace-export-server did not start')), 15_000);
  rl.once('line', (line) => { clearTimeout(timer); rl.close(); resolve((JSON.parse(line) as { url: string }).url); });
  child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`trace-export-server exited (${code})`)); });
});

const stopChild = async (child: ChildProcess) => {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise<void>((resolve) => {
    const t = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 3_000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
  });
};

const cleanEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PHOENIX_')));

export const withRun = async (page: Page, body: (run: TraceRun) => Promise<void>) => {
  const child = spawn('npx', ['tsx', 'e2e/trace-export-server.ts'], { cwd: QA, env: cleanEnv(), stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    const url = await waitReady(child);
    const send = (cmd: ServerCmd) => { child.stdin?.write(`${cmd}\n`); };
    await body({ page, url, send });
    // The page asks for the export status every 2 s: leave it first, so no request meets a server that is shutting down.
    await page.goto('about:blank');
  } finally { await stopChild(child); }
};

export const allSent = async (run: TraceRun) => {
  await run.page.goto(`${run.url}/parent/trace`);
  await expect(run.page.getByText('Phoenix 同步：已全部发送')).toBeVisible();
};

export const voiceText = async (run: TraceRun) => {
  run.send('voice');
  const row = run.page.locator('table.trace-list tbody tr').filter({ hasText: 'seeduplex-1.2.6.1' }).first();
  await expect(async () => {
    await run.page.reload();
    await expect(row).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 5_000 });
  await row.click();
  const detail = run.page.locator('article.trace-detail');
  await expect(detail).toContainText('她：八加五等于几呀？');
  await expect(detail).toContainText('猫老师：先从八往后数五个吧！');
  await expect(detail.getByRole('button', { name: /重放/ })).toHaveCount(0);
  await expect(detail).not.toContainText('提示词已清除');
  await expect(run.page.getByText('Phoenix 同步：已全部发送')).toBeVisible({ timeout: 10_000 });
};

export const waitingWhileDown = async (run: TraceRun) => {
  run.send('down');
  run.send('add');
  await run.page.reload();
  await expect(run.page.getByText(/Phoenix 同步：1 条待发送.*暂时不可用/)).toBeVisible();
};

export const pendingClearWhileDown = async (run: TraceRun) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  let delayed = false;
  await run.page.route('**/api/trace/status', async (route) => {
    if (!delayed) { delayed = true; await held; }
    await route.continue();
  });
  await run.page.getByRole('button', { name: '清除记录' }).click();
  await expect(run.page.getByText('费用记录和学习情况里的配图会保留')).toBeVisible();
  await run.page.getByRole('button', { name: '确定清除' }).click();
  await expect(run.page.getByText(/Phoenix 待清除状态未确认/)).toBeVisible();
  await expect(run.page.getByText('Phoenix 已清除')).toHaveCount(0);
  release();
  await expect(run.page.getByText(/Phoenix 同步：Phoenix 待清除/)).toBeVisible({ timeout: 10_000 });
  await expect(run.page.getByText('Phoenix 已清除')).toHaveCount(0);
  await run.page.unroute('**/api/trace/status');
};

export const clearedAfterRecovery = async (run: TraceRun) => {
  run.send('up');
  await expect(run.page.getByText('Phoenix 同步：已全部发送')).toBeVisible({ timeout: 10_000 });
  await expect(run.page.getByText(/Phoenix 已清除/)).toBeVisible({ timeout: 10_000 });
};

export const checkLayout = async (run: TraceRun, width: number) => {
  await expect(run.page.getByText('Phoenix 同步：已全部发送')).toBeVisible();
  const { scroll, client } = await run.page.evaluate<{ scroll: number; client: number }>('({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth })');
  expect(scroll, `/parent/trace scrolls sideways at ${width} px`).toBeLessThanOrEqual(client);
};

export const callAttempts = async (run: TraceRun) => {
  run.send('retry');
  run.send('single');
  const retryRow = run.page.locator('table.trace-list tbody tr').filter({ hasText: '批改作业' }).first();
  const singleRow = run.page.locator('table.trace-list tbody tr').filter({ hasText: '讲解错题' }).first();
  await expect(async () => {
    await run.page.reload();
    await expect(retryRow).toBeVisible({ timeout: 500 });
    await expect(singleRow).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 5_000 });
  await retryRow.click();
  const detail = run.page.locator('article.trace-detail');
  await expect(detail).toContainText('共请求 2 次：第 1 次 60 秒超时，第 2 次 12 秒成功');
  await expect(detail).toContainText('dashscope.aliyuncs.com');
  await singleRow.click();
  await expect(detail).toContainText('dashscope.aliyuncs.com');
  await expect(detail).not.toContainText('共请求');
  await expect(detail.locator('dt', { hasText: /^请求$/ })).toHaveCount(0);
};
