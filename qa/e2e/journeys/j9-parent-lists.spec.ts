// J9 Parent lists: 费用, 调用记录, 学习情况 (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j9-parent-lists.md):
// filters and paging live in the URL (they survive a reload), changing a filter goes back to page 1, empty states
// say so, and no page scrolls sideways on a 390 px phone.
import { expect, test, type Page } from '@playwright/test';
import { addTabs, replaceTab, removeTabs } from '../html-tabs';
import * as traceExport from '../trace-export-steps';
import { consoleErrors, MAC, step, viewportStep } from './steps';

test.use(MAC);

const pager = (page: Page) => page.getByRole('navigation', { name: '翻页' });
const filter = (page: Page, label: string) => page.getByRole('group', { name: '筛选' }).getByLabel(label);
const kpi = (page: Page, label: string) => page.locator('.kpi').filter({ hasText: label }).locator('b');

// Journeys share one server per run, so earlier journeys add calls and attempts: expected counts come from the API
// (the screen must agree with the server), never from seed constants.
const calls = async (page: Page, q = ''): Promise<number> => (await (await page.request.get(`/api/usage/calls${q}`)).json()).total;
const done = async (page: Page, q = ''): Promise<number> => (await (await page.request.get(`/api/summary${q}`)).json()).total;
const pages = (total: number) => Math.max(1, Math.ceil(total / 20));

const noSideScroll = async (page: Page, path: string) => {
  await page.goto(path);
  await page.locator('section.card h2').first().waitFor();
  // A string runs in the page (qa has no DOM types).
  const { scroll, client } = await page.evaluate<{ scroll: number; client: number }>('({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth })');
  expect(scroll, `${path} scrolls sideways at 390 px`).toBeLessThanOrEqual(client);
};

test('J9 parent lists: filters and pages in the URL, empty states, no sideways scroll on a phone', async ({ page }, info) => {
  const errors = consoleErrors(page);

  await step(page, info, 1, 'costs', async () => {
    await page.goto('/parent/costs');
    await expect(page.locator('.stat .k').first()).toHaveText('孩子使用');
    const total = await calls(page);
    expect(total).toBeGreaterThan(20); // the seed alone has 24, so there is always a second page
    await expect(pager(page)).toContainText(`第 1 / ${pages(total)} 页 · 共 ${total} 条`);
  });

  await step(page, info, 2, 'costs-filtered', async () => {
    await filter(page, '用途').selectOption({ label: '出练习题' });
    await expect(page).toHaveURL(/[?&]purpose=practice(&|$)/);
    const practice = await calls(page, '?purpose=practice');
    await expect(pager(page)).toContainText(`第 1 / ${pages(practice)} 页 · 共 ${practice} 条`);
    await page.reload(); // the filter lives in the URL
    await expect(filter(page, '用途')).toHaveValue('practice');
    await expect(pager(page)).toContainText(`共 ${practice} 条`);
  });

  await step(page, info, 3, 'costs-empty', async () => {
    await filter(page, '结果').selectOption({ label: '失败' });
    await expect(page.getByText('没有符合条件的调用记录。')).toBeVisible();
    await expect(pager(page)).toContainText('共 0 条');
    await page.getByRole('button', { name: '清除筛选' }).click();
    await expect(page).toHaveURL(/\/parent\/costs$/);
    await expect(pager(page)).toContainText(`共 ${await calls(page)} 条`);
  });

  await step(page, info, 4, 'trace-page-2', async () => {
    const total = await calls(page);
    await page.goto('/parent/trace');
    await pager(page).getByRole('button', { name: '下一页' }).click();
    await expect(page).toHaveURL(/[?&]page=2(&|$)/);
    await expect(pager(page)).toContainText(`第 2 / ${pages(total)} 页 · 共 ${total} 条`);
    await expect(page.locator('table.trace-list tbody tr')).toHaveCount(Math.min(20, total - 20));
    await page.reload();
    await expect(pager(page)).toContainText(`第 2 / ${pages(total)} 页`);
    await filter(page, '模型').selectOption('qwen3.8-flash'); // a new filter starts again at page 1
    await expect(page).not.toHaveURL(/page=2/);
    await expect(pager(page)).toContainText('第 1 / 1 页 · 共 3 条'); // only seeded rows use the real model names
  });

  await step(page, info, 5, 'dashboard', async () => {
    await page.goto('/parent/dashboard');
    await expect(kpi(page, '做过的题')).toHaveText(String(await done(page)));
    await expect(page.getByRole('heading', { name: '答题记录' })).toBeVisible();
    await filter(page, '科目').selectOption({ label: '语文' });
    await expect(page).toHaveURL(/[?&]subject=chinese(&|$)/);
    const chinese = String(await done(page, '?subject=chinese'));
    await expect(kpi(page, '做过的题')).toHaveText(chinese);
    await page.reload();
    await expect(kpi(page, '做过的题')).toHaveText(chinese);
  });

  await step(page, info, 6, 'dashboard-empty', async () => {
    await filter(page, '来源').selectOption({ label: '练习' }); // no journey or seed row is 语文 practice
    await expect(page.getByText('没有符合条件的记录。')).toBeVisible();
  });

  await step(page, info, 7, 'phone-390', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ['/parent/costs', '/parent/trace', '/parent/dashboard', '/parent/settings', '/parent/lab']) await noSideScroll(page, path);
  });

  expect(errors).toEqual([]);
});

test('J9 trace export status shows sent, waiting, pending clear and cleared across 1280 and 390', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await traceExport.withRun(page, async (run) => {
    await step(page, info, 1, 'trace-all-sent', () => traceExport.allSent(run));
    await step(page, info, 2, 'trace-voice-text', () => traceExport.voiceText(run));
    await step(page, info, 3, 'trace-waiting-down', () => traceExport.waitingWhileDown(run));
    await step(page, info, 4, 'trace-pending-clear', () => traceExport.pendingClearWhileDown(run));
    await step(page, info, 5, 'trace-cleared-recovered', () => traceExport.clearedAfterRecovery(run));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await viewportStep(page, info, 6, 'trace-status-layout', () => traceExport.checkLayout(run, width));
    }
    await page.setViewportSize({ width: 1280, height: 844 });
    await step(page, info, 7, 'trace-call-attempts', () => traceExport.callAttempts(run));
  });
  expect(errors).toEqual([]);
});

const routeOffsite = (page: Page, status: number, body: unknown) =>
  page.route('**/api/offsite/status', (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }));

const showUnset = async (page: Page) => {
  await routeOffsite(page, 200, { setUp: false, database: null, photos: null, warning: null });
  await page.goto('/parent/settings');
  await expect(page.getByRole('heading', { name: '异地备份' })).toBeVisible();
  await expect(page.getByText('未设置')).toBeVisible();
};

const showWarning = async (page: Page) => {
  await page.unroute('**/api/offsite/status');
  await routeOffsite(page, 200, { setUp: true, database: { at: '2026-12-22T19:45:00.000Z' }, photos: { at: '2026-12-10T20:15:00.000Z' }, warning: 'both' });
  await page.reload();
  await expect(page.getByText('数据库：2026/12/23 03:45')).toBeVisible();
  await expect(page.getByText('照片：2026/12/11 04:15')).toBeVisible();
  await expect(page.getByText('备份超过 48 小时没有成功，请检查服务器。')).toBeVisible();
  await expect(page.getByText('照片备份超过 8 天没有成功，请检查服务器。')).toBeVisible();
};

const showError = async (page: Page) => {
  await page.unroute('**/api/offsite/status');
  await routeOffsite(page, 500, { error: 'boom' });
  await page.reload();
  await expect(page.getByText('读不到备份状态')).toBeVisible();
  await expect(page.getByRole('heading', { name: '模型' })).toBeVisible();
};

const checkOffsiteLayout = async (page: Page, width: number) => {
  await expect(page.getByRole('heading', { name: '异地备份' })).toBeVisible();
  const { scroll, client } = await page.evaluate<{ scroll: number; client: number }>('({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth })');
  expect(scroll, `/parent/settings scrolls sideways at ${width} px`).toBeLessThanOrEqual(client);
};

test('J9 offsite backup status shows unset, dates, warnings, errors and retention across 1280 and 390', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'offsite-unset', () => showUnset(page));
  await step(page, info, 2, 'offsite-warning', () => showWarning(page));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await viewportStep(page, info, 3, 'offsite-layout', () => checkOffsiteLayout(page, width));
  }
  await step(page, info, 4, 'offsite-error', () => showError(page));
  await step(page, info, 5, 'offsite-retention-note', async () => {
    await page.goto('/parent/trace');
    await expect(page.getByText(/每晚服务器备份最多保留 14 天；加密的异地备份中，文字最多保留 90 天，照片最多保留 35 天。/)).toBeVisible();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.getByText(/异地备份要先在服务器上设置好才会运行。/)).toBeVisible();
    }
  });
  expect(errors.filter((e) => e !== 'HTTP 500 /api/offsite/status' && !/status of 500|Failed to load resource/i.test(e))).toEqual([]);
});

test('J9 named HTML tabs persist, isolate scripts, replace and remove files', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'html-tabs', () => addTabs(page));
  await step(page, info, 2, 'html-replace', () => replaceTab(page));
  await step(page, info, 3, 'html-remove', () => removeTabs(page));
  expect(errors).toEqual([]);
});
