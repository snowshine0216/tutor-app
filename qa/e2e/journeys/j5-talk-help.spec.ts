// J5 Talk help questions (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j5-talk-help.md):
// "田字怎么写？" → show_writing → stroke order on screen. Then a sheet is checked, and while item 2 waits for her answer
// she asks "这个字怎么读？" → record_attempt with a help question → the tutor answers it, the mark does not change, and
// her question is not saved as item 2's answer (D29; P2 review #10).
import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic, MIC_LAUNCH, sayLine } from './mic';
import { serveStrokeData } from './strokes-fixture';

test.use(MIC_LAUNCH);

const captions = (page: Page) => page.locator('ol.captions');
type Row = { ts: number; question: string; student: string; right: boolean };
const savedSince = async (page: Page, since: number): Promise<Row[]> =>
  ((await (await page.request.get('/api/attempts?size=100')).json()).rows as Row[]).filter((r) => r.ts >= since);

test('J5 talk help: she asks how to write and how to read 田; strokes are shown and her question is not saved as an answer', async ({ page }, info) => {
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

  await step(page, info, 3, 'sheet-on-screen', async () => {
    await sayLine(page, 'check.wav');
    await expect(page.getByText('拍一张作业照片给喵老师看吧 📷')).toBeVisible();
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.locator('.talk-list li')).toHaveCount(5);
    await expect(page.locator('.talk-list li.unsure')).toContainText('12');
    await expect(captions(page)).toContainText('我看到第 2 题你写的是 12，对吗？');
  });

  await step(page, info, 4, 'how-to-read', async () => {
    await sayLine(page, 'read.wav');
    await expect(captions(page)).toContainText('这个字怎么读？');
    await expect(captions(page)).toContainText('这个字读 tián'); // the tool said "not an answer", so the tutor answers her question
    await expect(page.locator('.talk-list li.unsure')).toContainText('12'); // item 2 still waits for her answer
    expect(await savedSince(page, since)).toEqual([]);
  });

  await step(page, info, 5, 'ended-question-not-saved', async () => {
    await page.getByRole('button', { name: '结束' }).click();
    await expect(page.getByRole('button', { name: '🎙️ 开始聊天' })).toBeVisible();
    // The four settled answers are saved as one check. Item 2 was never confirmed, so it is not saved at all; had her
    // question been taken as its answer, a fifth row would hold "这个字怎么读" (red check: 5 rows).
    await expect.poll(async () => (await savedSince(page, since)).length).toBe(4);
    const rows = await savedSince(page, since);
    expect(rows.map((r) => r.question)).not.toContain('7 + 6 =');
    expect(rows.filter((r) => r.student.includes('怎么读'))).toEqual([]);
  });

  expect(errors).toEqual([]);
});
