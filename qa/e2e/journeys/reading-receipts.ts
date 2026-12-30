import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

type Attempt = { question: string; student: string; right: boolean; failCount: number; id: string };
const attempts = async (page: Page): Promise<Attempt[]> =>
  (await (await page.request.get('/api/attempts?subject=english&size=100')).json()).rows;

// reading.receipt.source: exact text, and the absence of the opposite label, beside the 记为待复习题 control.
const LABEL = { manual: '已手动加入学习情况', auto: '已自动加入学习情况' } as const;
export type Receipt = keyof typeof LABEL | 'none';

const image = (name: string) => fileURLToPath(new URL(`../../evals/grading/synthetic/${name}`, import.meta.url));

export const openQuestion = async (page: Page, name: string, focus = ''): Promise<string> => {
  await page.goto('/read');
  if (focus) await page.getByLabel('想看哪一题？').fill(focus);
  const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/read');
  await page.locator('input[type=file]:not([capture])').setInputFiles(image(name));
  await done;
  const firstRow = page.getByRole('region', { name: '题目列表' }).locator('button.q-row').first();
  await expect(page.locator('.read-along')).toBeVisible();
  if (await firstRow.isVisible()) await firstRow.click();
  const card = page.locator('.question-card .original');
  await expect(card).toBeVisible();
  return (await card.textContent()) ?? '';
};

export const expectReceipt = async (page: Page, kind: Receipt) => {
  const shown = page.locator('.study-later .receipt .ok');
  if (kind === 'none') await expect(shown).toHaveCount(0);
  else await expect(shown).toHaveText(LABEL[kind]);
  const other = kind === 'manual' ? LABEL.auto : kind === 'auto' ? LABEL.manual : null;
  if (other) await expect(page.locator('.read-along')).not.toContainText(other);
  await expect(page.getByText(/已(?:手动|自动)加入学习情况/)).toHaveCount(kind === 'none' ? 0 : 1); // one announcement only
  await expect(page.locator('.study-later .receipt')).toHaveAttribute('role', 'status');
};

export const rowsFor = async (page: Page, question: string) => (await attempts(page)).filter(a => a.question === question);

// One attempt, no extra failure increment, and nothing written as vocabulary.
export const expectSingleAttempt = async (page: Page, question: string) => {
  const rows = await rowsFor(page, question);
  expect(rows).toHaveLength(1);
  expect(rows[0].failCount ?? 1).toBe(1);
  const { entries } = await (await page.request.get('/api/knowledge')).json();
  expect(entries.some((e: { topic: string }) => e.topic.includes(question))).toBe(false);
};
