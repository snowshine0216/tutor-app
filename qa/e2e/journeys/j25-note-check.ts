import { expect } from '@playwright/test';
import { card, open } from './j20-child';
import { uploadOne, type PhotoRun } from './j25-photos';

const runNoteThenCheck = async (run: PhotoRun, requested: Promise<void>, release: () => void) => {
  const row = card(run.page, run.title);
  await row.getByRole('textbox', { name: '备注' }).fill('刚写的备注');
  await row.getByRole('button', { name: '检查这张，第 1 张', exact: true }).click();
  await requested;
  await run.page.waitForTimeout(800);
  release();
  await expect(run.page).toHaveURL(/\/check$/);
  await expect(run.page.locator('.drop img')).toBeVisible();
  const week = await (await run.page.request.get(`/api/tasks?from=${run.day}&to=${run.day}`)).json() as { days: { tasks: { id: string; note: string }[] }[] };
  expect(week.days[0]?.tasks.find((t) => t.id === run.id)?.note).toBe('刚写的备注');
};

export const slowCheckAfterTypingNote = async (run: PhotoRun) => {
  await run.page.goto('/today'); await open(run.page, run.title); await uploadOne(run, 'sheet-1.png', 1);
  let release!: () => void, seen!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const requested = new Promise<void>((r) => { seen = r; });
  await run.page.route('**/api/photos/**', async (route) => { seen(); await gate; await route.continue().catch(() => undefined); });
  try { await runNoteThenCheck(run, requested, release); }
  finally { release(); await run.page.unroute('**/api/photos/**'); }
};
