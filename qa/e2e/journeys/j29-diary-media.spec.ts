import { expect, test } from '@playwright/test';
import { stubFontsAndClock } from './j26-repairs';
import {
  checkMobileReload, makeSampleVideo, mediaPanel, openTodayTab, setPhotoLimit,
  verifySingleAndBulkDelete, verifyUploadAndCounter, verifyViewersAndRange, verifyZeroCapDisablesAdd,
} from './j29-helpers';
import { consoleErrors, step } from './steps';

test.use({ timezoneId: 'Asia/Singapore' });

test('J29 diary photos and videos upload, Range 206 playback, caps, batch refusal and bulk delete', async ({ page }, info) => {
  const sample = makeSampleVideo();
  const errors = consoleErrors(page);
  let saw206 = false;
  page.on('response', (res) => { if (res.status() === 206 && res.url().includes('.mp4')) saw206 = true; });
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await stubFontsAndClock(page, '2027-06-15');
    await step(page, info, 1, 'set-photo-limit-2', async () => { await setPhotoLimit(page, '2'); await openTodayTab(page); });
    await step(page, info, 2, 'refuse-batch-and-upload-media', () => verifyUploadAndCounter(page, '照片 2/2 · 视频 1/5', sample.path));
    await step(page, info, 3, 'cap-zero-disables-add', () => verifyZeroCapDisablesAdd(page));
    await step(page, info, 4, 'photo-zoom-and-video-range-206', () => verifyViewersAndRange(page, () => saw206));
    await step(page, info, 5, 'single-and-bulk-delete', () => verifySingleAndBulkDelete(page));
    await step(page, info, 6, 'reload-and-mobile-390', () => checkMobileReload(page));
    await expect(mediaPanel(page)).toBeVisible();
    expect(errors).toEqual([]);
  } finally { sample.cleanup(); }
});
