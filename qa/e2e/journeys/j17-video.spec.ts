// J17 Video demos (B2, R53; .claude/skills/verify-tutor/features/j17-video.md): 视频小演示 is off by default, the parent
// turns it on in 设置, then 检查作业 explanations and 练一练 hints offer the priced 5-second clip. Nothing is requested
// before the tap. The scripted HappyWan transport keeps the task PENDING, so no clip is ever fetched.
import { expect, test, type Page } from '@playwright/test';
import { checkSheet, consoleErrors, step } from './steps';
import { ANSWERS } from '../practice-print';

const VIDEO_BUTTON = /生成 5 秒小演示/;
const setVideo = (page: Page, videoDemos: boolean) => page.request.put('/api/settings', { data: { videoDemos } });

test('J17 video demos: off by default, on in 设置, offered under explanations and hints, generated only on a tap', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const videoPosts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/video')) videoPosts.push(r.url()); });
  try {
    await step(page, info, 1, 'off-by-default', async () => {
      await checkSheet(page, 'sheet-1.png');
      await page.locator('.it.bad').getByRole('button', { name: '讲给我听' }).click();
      await expect(page.locator('.it.bad .ex')).toBeVisible();
      await expect(page.getByRole('button', { name: VIDEO_BUTTON })).toHaveCount(0);
    });

    await step(page, info, 2, 'turned-on', async () => {
      await page.goto('/parent/settings');
      const toggle = page.getByRole('checkbox', { name: /视频|小演示/ });
      await expect(toggle).not.toBeChecked();
      const saved = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
      await toggle.click(); // the box follows the saved settings, so it ticks after the PUT returns
      expect((await saved).status()).toBe(200);
      await expect(toggle).toBeChecked();
      expect((await (await page.request.get('/api/video/status')).json())).toMatchObject({ available: true, enabled: true });
    });

    await step(page, info, 3, 'check-explanation', async () => {
      await checkSheet(page, 'sheet-1.png');
      await page.locator('.it.bad').getByRole('button', { name: '讲给我听' }).click();
      const button = page.locator('.it.bad').getByRole('button', { name: VIDEO_BUTTON });
      await expect(button).toBeEnabled();
      expect(videoPosts).toEqual([]); // nothing is generated before the tap
      const made = page.waitForResponse((r) => r.url().endsWith('/api/video') && r.request().method() === 'POST');
      await button.click();
      const task = await made;
      expect(task.status()).toBe(200);
      expect(task.request().postDataJSON()).toEqual({ topic: '7 + 6 =' });
      await expect(page.locator('.it.bad .video-help [role=status]')).toContainText('正在制作');
      expect(videoPosts).toHaveLength(1);
    });

    await step(page, info, 4, 'practice-hint', async () => {
      await page.getByRole('tab', { name: '练一练' }).click();
      await expect(page.locator('.lv-dots i')).toHaveCount(6);
      await expect(page.getByRole('button', { name: VIDEO_BUTTON })).toHaveCount(0);
      await page.getByRole('textbox', { name: '在这里写答案' }).fill(String(Number(ANSWERS[0]) + 1));
      await page.getByRole('button', { name: '检查', exact: true }).click();
      await expect(page.locator('.fb.bad')).toBeVisible();
      await expect(page.locator('.pcard').getByRole('button', { name: VIDEO_BUTTON })).toBeEnabled();
      expect(videoPosts).toHaveLength(1);
    });
  } finally {
    await setVideo(page, false); // all journeys share one server
  }
  expect(errors).toEqual([]);
});
