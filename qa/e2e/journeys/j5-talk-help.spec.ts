// J5 Talk help questions (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j5-talk-help.md):
// "田字怎么写？" → show_writing → stroke order on screen; "这个字怎么读？" → record_attempt with a help question → the
// tutor answers it, nothing is marked, and no attempt is saved when the chat ends (D29).
import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, step } from './steps';
import { injectMic, MIC_LAUNCH, sayLine } from './mic';
import { serveStrokeData } from './strokes-fixture';

test.use(MIC_LAUNCH);

const captions = (page: Page) => page.locator('ol.captions');
const savedSince = async (page: Page, since: number): Promise<unknown[]> =>
  ((await (await page.request.get('/api/attempts?size=100')).json()).rows as { ts: number }[]).filter((r) => r.ts >= since);

test('J5 talk help: she asks how to write and how to read 田; strokes are shown and nothing is saved as an answer', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await serveStrokeData(page);
  const since = Date.now();

  await step(page, info, 1, 'live', async () => {
    await page.goto('/talk');
    await page.getByRole('button', { name: '🎙️ 开始聊天' }).click();
    await expect(page.getByText('说吧，老师在听！')).toBeVisible();
  });

  await step(page, info, 2, 'how-to-write', async () => {
    await sayLine(page, 'tian.wav');
    await expect(captions(page)).toContainText('田字怎么写？');
    await expect(page.locator('.talk-panel.writing h3')).toHaveText('怎么写 · 田');
    await expect(page.getByLabel('“田”的笔顺').locator('svg')).toBeVisible();
    await expect(captions(page)).toContainText('田字一共五笔');
  });

  await step(page, info, 3, 'how-to-read', async () => {
    await sayLine(page, 'read.wav');
    await expect(captions(page)).toContainText('这个字怎么读？');
    await expect(captions(page)).toContainText('这个字读 tián'); // the tool said "not an answer", so the tutor answers her question
    await expect(page.locator('.talk-list')).toHaveCount(0); // nothing was marked
  });

  await step(page, info, 4, 'ended-nothing-saved', async () => {
    await page.getByRole('button', { name: '结束' }).click();
    await expect(page.getByRole('button', { name: '🎙️ 开始聊天' })).toBeVisible();
    await page.waitForTimeout(500); // the relay saves on close; give it the same time J4 needs
    expect(await savedSince(page, since)).toEqual([]);
  });

  expect(errors).toEqual([]);
});
