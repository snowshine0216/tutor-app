// J18 A silent chat says so and comes back (R71; docs/SPEC-v0.6.4.md D61–D63;
// .claude/skills/verify-tutor/features/j18-talk-stall.md). A photo starts a conversation about it; her next line is heard but
// left unfinished and nothing more comes (the fake voice's photo-stall script). After 8 s the page says 喵老师没听到，
// reconnects, and the new conversation is about the same photo: she answers and the tutor replies. The sheet counts once (D18).
import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic, MIC_LAUNCH, sayLine } from './mic';

test.use(MIC_LAUNCH);

const captions = (page: Page) => page.locator('ol.captions');
type Row = { ts: number; question: string; student: string };
const savedSince = async (page: Page, since: number): Promise<Row[]> =>
  ((await (await page.request.get('/api/attempts?size=100')).json()).rows as Row[]).filter((r) => r.ts >= since);

test('J18 talk stall: a chat that goes silent after her line says so, reconnects about the same photo, and counts it once', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const since = Date.now();

  await step(page, info, 1, 'photo-chat', async () => {
    await page.goto('/talk');
    await page.getByRole('button', { name: '🎙️ 开始聊天' }).click();
    await expect(page.getByText('说吧，老师在听！')).toBeVisible();
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.locator('.talk-list li')).toHaveCount(5);
    await expect(captions(page)).toContainText('我看到第 2 题你写的是 12，对吗？');
  });

  await step(page, info, 2, 'stalled', async () => {
    await sayLine(page, 'check.wav');
    await expect(page.locator('ol.captions li.cap.open')).toContainText('yes go on'); // heard, never finished
    await expect(page.getByRole('status')).toHaveText('喵老师没听到，再说一次好吗？', { timeout: 15_000 });
  });

  await step(page, info, 3, 'reconnected-same-photo', async () => {
    await expect(captions(page)).not.toContainText('yes go on'); // a new conversation about the photo (F6)
    await expect(captions(page)).toContainText('我看到第 2 题你写的是 12，对吗？');
    await expect(page.locator('.talk-list li')).toHaveCount(5);
    await expect(page.getByText('说吧，老师在听！')).toBeVisible();
  });

  await step(page, info, 4, 'answered', async () => {
    await sayLine(page, 'thirteen.wav');
    await expect(captions(page)).toContainText('对啦，是 13！这张作业全对，真棒！');
    await expect(captions(page)).not.toContainText('yes go on'); // retired generation stays retired after recovery
    await expect(page.locator('ol.captions li.cap.open')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveCount(0); // the notice cleared when she spoke again
  });

  await step(page, info, 5, 'ended-saved-once', async () => {
    await page.getByRole('button', { name: '结束' }).click();
    await expect(page.getByRole('button', { name: '🎙️ 开始聊天' })).toBeVisible();
    // The stalled connection saved its 4 settled answers when it closed; the reconnected one saves the whole sheet again.
    // Per sheet only the latest check counts (D18), so 学习情况 holds each of the 5 questions once.
    await expect.poll(async () => (await savedSince(page, since)).length).toBe(5);
    const rows = await savedSince(page, since);
    expect(new Set(rows.map((r) => r.question)).size).toBe(5);
    expect(rows).toContainEqual(expect.objectContaining({ question: '7 + 6 =', student: '13' }));
  });

  expect(errors).toEqual([]);
});
