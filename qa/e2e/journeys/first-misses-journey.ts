// J11 B12: a photo answer and a direct voice answer both keep the first miss, and the dashboard shows it, on desktop and phone.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { pickPhoto, viewportStep } from './steps';
import { injectMic, sayLine } from './mic';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const rows = async (page: Page) => (await (await page.request.get('/api/attempts?subject=english&result=wrong&size=100')).json()).rows
  .filter((r: { question: string }) => r.question === 'Which one is a pet?');
const failCount = async (page: Page) => (await rows(page))[0]?.failCount;

const askText = async (page: Page, text: string) => {
  const asked = page.waitForResponse((r) => r.url().endsWith('/api/read/ask'));
  await page.getByLabel('继续提问').fill(text);
  await button(page, '提问').click();
  expect((await asked).ok()).toBe(true);
};

const typedAnswers = async (page: Page, before: number) => {
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await button(page, '学会了，看题目').click();
  await button(page, '下一题').click();
  await askText(page, 'apple');
  await expect(page.getByText('Not quite, apple is a fruit. Do you understand?')).toBeVisible();
  await expect(page.getByLabel('继续提问')).toHaveValue('');
  await expect.poll(() => failCount(page)).toBe(before + 1);
  await askText(page, 'cat');
  await expect(page.getByText('Great job, "cat" is right! You finished all the questions!')).toHaveCount(1);
};

// Re-identification is a new occurrence; voice emits ASR only, without check_answer.
const spokenAnswers = async (page: Page, before: number) => {
  await button(page, '重新识别').click();
  await button(page, '学会了，看题目').click();
  await button(page, '下一题').click();
  await button(page, '语音追问').click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  await sayLine(page, 'thirteen.wav');
  await expect.poll(() => failCount(page)).toBe(before + 2);
  await sayLine(page, 'thirteen.wav');
  await expect(page.getByText('Great job, "cat" is right!', { exact: false })).toBeVisible();
  await expect(page.getByText('Shall we do the next one?', { exact: false })).toHaveCount(0);
  await button(page, '结束语音').click();
};

const firstAnswer = async (page: Page, before: number) => {
  await typedAnswers(page, before);
  await spokenAnswers(page, before);
  expect(await rows(page)).toEqual([expect.objectContaining({ student: 'apple', right: false, failCount: before + 2 })]);
  const knowledge = await (await page.request.get('/api/knowledge')).json();
  expect(knowledge.entries.some((e: { topic: string }) => e.topic.includes('Which one is a pet'))).toBe(false);
};

const dashboard = async (page: Page, info: TestInfo, width: number, before: number) => {
  await page.goto('/parent/dashboard?subject=english&result=wrong');
  const row = page.locator('.history .mist').filter({ hasText: 'Which one is a pet?' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('她写的 apple');
  await expect(row).toContainText(`错 ${before + 2} 次`);
  await page.screenshot({ path: info.outputPath(`reading-dashboard-${width}.png`), fullPage: true });
};

export const firstMisses = async (page: Page, info: TestInfo) => {
  await injectMic(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const before = (await failCount(page)) ?? 0;
    await viewportStep(page, info, 8, 'first-answer', () => firstAnswer(page, before));
    await viewportStep(page, info, 9, 'dashboard', () => dashboard(page, info, width, before));
  }
};
