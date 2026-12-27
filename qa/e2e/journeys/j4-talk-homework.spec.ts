// J4 Talk: check homework by voice (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j4-talk-homework.md):
// injected mic → the scripted voice hears "帮我看看作业" → check_homework → the page asks for a photo → it is graded →
// the tutor asks to confirm the unsure reading → she says "是十三" → record_attempt → marks on screen and in captions →
// 结束 → her attempts are saved, as one check. F6 (R62): every photo starts a clean conversation about that photo — the
// captions clear, the new sheet is on top, and the previous sheet is saved at that moment.
import { expect, test, type Page } from '@playwright/test';
import { voiceSheet, consoleErrors, pickPhoto, step } from './steps';
import { injectMic, MIC_LAUNCH, sayLine } from './mic';

import { notesOnlyTalk } from './notes-page-journey';
import { slowTalkPhoto } from './photo-resilience';

test.use(MIC_LAUNCH);

const captions = (page: Page) => page.locator('ol.captions');
type Row = { ts: number; question: string; student: string; right: boolean };
// Attempts written since the journey started (/api/summary de-duplicates by question, so it cannot count them).
const savedSince = async (page: Page, since: number): Promise<Row[]> =>
  ((await (await page.request.get('/api/attempts?size=100')).json()).rows as Row[]).filter((r) => r.ts >= since);

test('J4 talk: she asks 喵老师 to check her homework, confirms a reading by voice, and the attempts are saved', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const since = Date.now();

  await step(page, info, 1, 'live', async () => {
    await page.goto('/talk');
    await page.getByRole('button', { name: '🎙️ 开始聊天' }).click();
    await expect(page.getByText('说吧，老师在听！')).toBeVisible();
  });

  await step(page, info, 2, 'asked-for-photo', async () => {
    await sayLine(page, 'check.wav');
    await expect(captions(page)).toContainText('帮我看看今天的数学作业');
    await expect(page.getByRole('status')).toHaveText('拍一张作业照片给喵老师看吧 📷');
    await expect(page.getByRole('button', { name: '先不拍' })).toBeVisible();
  });

  await step(page, info, 3, 'sheet-on-screen', async () => {
    await voiceSheet(page, 'sheet-1.png');
    await expect(page.locator('.talk-list li')).toHaveCount(5);
    await expect(page.locator('.talk-list li.unsure')).toContainText('12');
    await expect(captions(page)).toContainText('我看到第 2 题你写的是 12，对吗？');
    await expect(captions(page)).not.toContainText('帮我看看今天的数学作业'); // a new conversation about this photo (F6)
  });

  await step(page, info, 4, 'confirmed-by-voice', async () => {
    await sayLine(page, 'thirteen.wav');
    await expect(captions(page)).toContainText('是十三。');
    await expect(captions(page)).toContainText('对啦，是 13！这张作业全对，真棒！');
    await expect(page.locator('.talk-list li.unsure')).toHaveCount(0);
    await expect(page.locator('.talk-list li').nth(1)).toContainText('13');
    expect(await savedSince(page, since)).toEqual([]); // nothing saved while the conversation is still going
  });

  await step(page, info, 5, 'new-photo-new-chat', async () => {
    await pickPhoto(page, 'sheet-2.png');
    await expect(page.locator('.talk-panel h3')).toHaveText('减法和填空');
    await expect(captions(page)).toContainText('我看到第 1 题你写的是 8，对吗？');
    await expect(captions(page)).not.toContainText('对啦，是 13'); // nothing of the previous photo's conversation (F6)
    await expect.poll(async () => (await savedSince(page, since)).length).toBe(5); // the first sheet, saved as one check
    expect(await savedSince(page, since)).toContainEqual(expect.objectContaining({ question: '7 + 6 =', student: '13', right: true }));
  });

  await step(page, info, 6, 'ended-and-saved', async () => {
    await page.getByRole('button', { name: '结束' }).click();
    await expect(page.getByRole('button', { name: '🎙️ 开始聊天' })).toBeVisible();
    await expect.poll(async () => (await savedSince(page, since)).length).toBe(8); // + the second sheet's 3 settled answers
  });

  expect(errors).toEqual([]);
});

test('J4 a slow full worksheet keeps progress visible and returns a partial page', async ({ page }, info) => {
  await slowTalkPhoto(page, info);
  await expect(page.locator('ol.captions')).toContainText('第24题，请补拍。');
  await expect(page.locator('.talk-list li')).toHaveCount(5);
});

test('J4 notes-only page teaches key points and saves no attempts', async ({ page }, info) => {
  const since = Date.now();
  await notesOnlyTalk(page, info);
  expect(await savedSince(page, since)).toEqual([]);
});
