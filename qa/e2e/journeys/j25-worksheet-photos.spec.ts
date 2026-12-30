import { test } from '@playwright/test';
import { step, viewportStep } from './steps';
import {
  addTwoAndZoom, atPhotoDay, atPhotoWidths, completeRetryUpload, gradeOpenedPhoto,
  openCheckWithoutGrading, refuseAndRetryUpload, reloadAndCheckOtherDay, removeOneWithConfirm,
} from './j25-photos';
import {
  failedUploadCoveredByForm, heldPhotoShownOnOtherDay, parentEditBlockedByUpload,
  refusalNoticeOtherDayAndView, slowCheckAfterLeaving, slowCheckKeepsParentForm,
} from './j25-repairs';
import { slowCheckAfterTypingNote } from './j25-note-check';
import { newPhotoClearsSavedResult } from './j25-saved-result';

test.use({ timezoneId: 'Asia/Singapore' });
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
});

test('J25 adds two worksheet photos, zooms one, keeps days separate and removes one', async ({ page }, info) => {
  await atPhotoWidths(page, 0, '练习单照片', 'daily', async (run) => {
    await viewportStep(page, info, 1, 'add-two-and-zoom', () => addTwoAndZoom(run));
    await viewportStep(page, info, 2, 'reload-and-other-day', () => reloadAndCheckOtherDay(run));
    await viewportStep(page, info, 3, 'remove-with-confirm', () => removeOneWithConfirm(run));
  });
});

test('J25 keeps a refused upload for retry and persists it after reload', async ({ page }, info) => {
  await atPhotoWidths(page, 3, '重试照片', 'none', async (run) => {
    await viewportStep(page, info, 1, 'upload-refused', () => refuseAndRetryUpload(run));
    await viewportStep(page, info, 2, 'upload-retried-after-reload', () => completeRetryUpload(run));
  }, true);
});

test('J25 opens 检查作业 with 检查这张 and grades only after 开始检查 is tapped', async ({ page }, info) => {
  await atPhotoWidths(page, 6, '检查照片', 'none', async (run) => {
    await viewportStep(page, info, 1, 'open-check-no-grade', () => openCheckWithoutGrading(run));
    await viewportStep(page, info, 2, 'grade-after-tap', () => gradeOpenedPhoto(run));
    await viewportStep(page, info, 3, 'new-photo-clears-saved-result', () => newPhotoClearsSavedResult(run));
  });
});

test('J25 ignores a slow 检查这张 load after leaving for another page', async ({ page }, info) => {
  await atPhotoWidths(page, 9, '慢加载', 'none', async (run) => {
    await viewportStep(page, info, 1, 'slow-check-after-leave', () => slowCheckAfterLeaving(run));
  });
});

test('J25 blocks a parent edit on a failing upload and lists the held photo on another day', async ({ page }, info) => {
  await atPhotoWidths(page, 12, '拦截修改', 'daily', async (run) => {
    await viewportStep(page, info, 1, 'parent-blocked-by-upload', () => parentEditBlockedByUpload(run));
    await viewportStep(page, info, 2, 'held-photo-other-day', () => heldPhotoShownOnOtherDay(run));
  }, true);
});

test('J25 keeps a parent form when a slow 检查这张 finishes', async ({ page }, info) => {
  await atPhotoDay(page, '2028-04-03', '表单防覆盖', 'none', async (run) => {
    await step(page, info, 1, 'slow-check-keeps-parent-form', () => slowCheckKeepsParentForm(run));
  });
});

test('J25 shows a failed upload notice while the parent form covers its card', async ({ page }, info) => {
  await atPhotoDay(page, '2028-04-10', '覆盖提示', 'none', async (run) => {
    await step(page, info, 1, 'failed-upload-covered-by-form', () => failedUploadCoveredByForm(run));
  }, 1);
});

test('J25 shows a refused removal notice on another day and in 周 view', async ({ page }, info) => {
  await atPhotoDay(page, '2028-04-17', '跨天删失败', 'daily', async (run) => {
    await step(page, info, 1, 'refusal-notice-other-day-and-view', () => refusalNoticeOtherDayAndView(run));
  }, 2);
});

test('J25 opens slow 检查这张 after typing a note and saves the note', async ({ page }, info) => {
  await atPhotoDay(page, '2028-05-01', '备注慢查', 'none', async (run) => {
    await step(page, info, 1, 'slow-check-after-typing-note', () => slowCheckAfterTypingNote(run));
  });
});
