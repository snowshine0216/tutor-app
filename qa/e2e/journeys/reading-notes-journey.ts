// J11 (T128): on 拍照读题, the recorded photo call carries no saved notes, and typing 怎么做 gets only the fitting note.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { startFigureWorld } from '../figure-world';

const FIT_NOTE = { subject: 'english', state: 'learned', topic: 'draw a line', note: '读题笔记命中：把左边的词和右边的意思连起来。', pitfalls: '' };
const OTHER_NOTE = { subject: 'english', state: 'learned', topic: 'weather words', note: '读题笔记无关：sunny 是晴天。', pitfalls: '' };

const openPromptInTrace = async (parent: Page, base: string, purpose: 'read' | 'read-followup') => {
  await parent.goto(`${base}/parent/trace?purpose=${purpose}`);
  const row = parent.locator('table.trace-list tbody tr').first();
  await expect(row).toBeVisible();
  await row.click();
  const detail = parent.locator('article.trace-detail');
  const summary = detail.locator('summary', { hasText: '提示词' });
  await expect(summary).toBeVisible();
  const open = await summary.evaluate((el) => el.parentElement?.hasAttribute('open') ?? false);
  if (!open) await summary.click();
  return detail.locator('pre.trace-pre').first();
};

const checkPhotoCall = async (page: Page, parent: Page, base: string) => {
  await page.goto(`${base}/read`);
  await pickPhoto(page, 'sheet-7.png');
  await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
  await expect(page.locator('.question-card .original')).toHaveText('Draw a line from each word to what it means.');
  const prompt = await openPromptInTrace(parent, base, 'read');
  await expect(prompt).not.toContainText(FIT_NOTE.note);
  await expect(prompt).not.toContainText(OTHER_NOTE.note);
};

const checkHowCall = async (page: Page, parent: Page, base: string) => {
  await page.getByLabel('继续提问').fill('怎么做？');
  await page.getByRole('button', { name: '提问', exact: true }).click();
  await expect(page.locator('.follow-up [aria-live] > div').last()).toBeVisible();
  const prompt = await openPromptInTrace(parent, base, 'read-followup');
  await expect(prompt).toContainText(FIT_NOTE.note);
  await expect(prompt).toContainText('"items":[{"n":1,"records":');
  await expect(prompt).not.toContainText(OTHER_NOTE.note);
};

const run = async (page: Page, info: TestInfo, base: string) => {
  const parent = await page.context().newPage();
  try {
    for (const data of [FIT_NOTE, OTHER_NOTE]) {
      expect((await page.request.post(`${base}/api/knowledge`, { data })).status()).toBe(200);
    }
    await step(page, info, 1, 'photo-no-note', () => checkPhotoCall(page, parent, base));
    await step(page, info, 2, 'how-gets-note', () => checkHowCall(page, parent, base));
  } finally { await parent.close(); }
};

export const readingNotesJourney = async (page: Page, info: TestInfo) => {
  const world = await startFigureWorld({ figures: false });
  try {
    const errors = consoleErrors(page);
    await run(page, info, world.url);
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};
