import { expect, test } from '@playwright/test';
import { consoleErrors, step, viewportStep } from './steps';
import { addBoth, askDeleteOnward, atParentWidths, deleteOne, deleteRest, editOne, editOnward, verifyAdded } from './j24-parent';
import { refusedForm, renameWithNote, retryForm, verifyRenamedNote } from './j24-parent-save';
import { cancelMissingByKeyboard, closeMissingByDay, focusAfterCancel, focusAfterMutation, inspectFreshEdit, keepMissingForm, waitForFreshEdit } from './j24-parent-review';
import { deleteOneOffKeepsLater, failedOtherDayBanner, goneNoteWhileAway, goneRecordWhileAway, leftParentSaveFailed, reopenLeftParentForm } from './j24-unsaved';
import { hiddenParentRefusedNextDay, imeChosenSaved, reopenEditNotice, switchFormKeepsText } from './j24-review2';
import { runningNoticeAcrossTab } from './j24-notice-running';
import { failedNoteCoveredByForm, minutesFollowSplit, minutesGoneDismiss } from './j24-followup';
import { runLostAddAnswerRetry, runRevertFieldAfterLostEdit, runTwoDevicesNoteMerge } from './j24-sync';
import { add, button, card, checkCalendar, counts, daily, hideWithNote, isolatedDay, mark, monday, nextWeek, noHorizontalScroll, note, noteBox, oneOff, open, record, reloadRecord, retryNote, retryTitle, saved, switchAway, tabTitle, travel, undo } from './j24-child';
test.use({ timezoneId: 'Asia/Singapore' });
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.clock.setFixedTime(new Date('2026-12-28T10:00:00+08:00'));
});
test('J24 saves done, time, difficulty and note through reload and undo', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await add(page, oneOff);
  await add(page, daily, 'daily', monday, '2027-01-03');
  const baseline = await counts(page);
  await page.goto('/check');
  await expect(page).toHaveURL(/\/check$/);
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await step(page, info, 1, 'open-today-820', () => checkCalendar(page, baseline));
  await step(page, info, 2, 'record-task-820', () => record(page, baseline.today));
  await page.setViewportSize({ width: 390, height: 844 });
  await step(page, info, 3, 'record-after-reload-390', async () => { await reloadRecord(page, true); });
  await step(page, info, 4, 'undo-and-reload', () => undo(page, baseline.today));
  expect(errors).toEqual([]);
});
test('J24 visits last week and next week with separate daily records', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await add(page, travel, 'daily', '2026-12-21', '2027-01-04');
  await page.goto('/today');
  await step(page, info, 1, 'start-daily-record', async () => {
    await mark(page, travel).click();
    await noteBox(page, travel).fill(note);
    await noteBox(page, travel).blur();
    await saved(page, travel);
  });
  const bubble = await page.locator('.bubble').innerText();
  await step(page, info, 2, 'last-week', async () => {
    await button(page, '‹ 前一天').click();
    await expect(page.getByRole('heading', { name: '12月27日 星期日' })).toBeVisible();
    await isolatedDay(page, travel, bubble);
  });
  await step(page, info, 3, 'next-week-and-back', () => nextWeek(page, bubble));
  expect(errors).toEqual([]);
});
test('J24 keeps a failed note and saves it on retry', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const id = await add(page, retryTitle);
  await page.route(`**/api/tasks/${id}/days/${monday}`, (route) => route.abort(), { times: 1 });
  await page.goto('/today');
  await step(page, info, 1, 'note-failed', async () => {
    await open(page, retryTitle);
    await noteBox(page, retryTitle).fill(note);
    await noteBox(page, retryTitle).blur();
    await expect(card(page, retryTitle).getByRole('status')).toHaveText('没保存。');
    await expect(noteBox(page, retryTitle)).toHaveValue(note);
  });
  await step(page, info, 2, 'retry-and-reload', () => retryNote(page));
  expect(errors).toEqual([expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED']);
});
test('J24 flushes a note on app tab change and keeps it through reload', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const id = await add(page, tabTitle);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/today');
  await step(page, info, 1, 'switch-away-and-back-390', () => switchAway(page, id));
  await step(page, info, 2, 'note-after-reload-390', async () => {
    await page.reload();
    await open(page, tabTitle);
    await expect(noteBox(page, tabTitle)).toHaveValue(note);
    await noHorizontalScroll(page);
  });
  await step(page, info, 3, 'save-when-hidden-390', () => hideWithNote(page, id));
  expect(errors).toEqual([]);
});

test('J24 adds a one-off and a bounded weekly task', async ({ page }, info) => {
  await atParentWidths(page, 4, async (run) => {
    await viewportStep(page, info, 1, 'parent-add-tasks', () => addBoth(run));
    await viewportStep(page, info, 2, 'parent-added-tasks-after-reload', () => verifyAdded(run));
  });
});
test('J24 edits one occurrence then edits onward without changing earlier work', async ({ page }, info) => {
  await atParentWidths(page, 7, async (run) => {
    await viewportStep(page, info, 1, 'parent-edit-one-day', () => editOne(run));
    await viewportStep(page, info, 2, 'parent-edit-onward', () => editOnward(run));
  });
});
test('J24 cancels and confirms day, onward and one-off deletion', async ({ page }, info) => {
  await atParentWidths(page, 10, async (run) => {
    await viewportStep(page, info, 1, 'parent-delete-one-day', () => deleteOne(run));
    await viewportStep(page, info, 2, 'parent-confirm-onward-delete', () => askDeleteOnward(run));
    await viewportStep(page, info, 3, 'parent-delete-onward-and-one-off', () => deleteRest(run));
  });
});
test('J24 keeps a refused form and saves on retry', async ({ page }, info) => {
  await atParentWidths(page, 13, async (run) => {
    await viewportStep(page, info, 1, 'parent-save-refused', () => refusedForm(run));
    await viewportStep(page, info, 2, 'parent-form-retry', () => retryForm(run));
  }, true);
});
test('J24 saves a pending note before renaming onward', async ({ page }, info) => {
  await atParentWidths(page, 16, async (run) => {
    await viewportStep(page, info, 1, 'parent-waits-for-note', () => renameWithNote(run));
    await viewportStep(page, info, 2, 'parent-note-after-rename', () => verifyRenamedNote(run));
  });
});
test('J24 keeps a draft when another device removes the task', async ({ page }, info) => {
  await atParentWidths(page, 19, async (run) => {
    await viewportStep(page, info, 1, 'parent-missing-edit', () => keepMissingForm(run, false));
    await cancelMissingByKeyboard(run);
    await viewportStep(page, info, 2, 'parent-missing-delete', () => keepMissingForm(run, true));
    await closeMissingByDay(run);
  }, [404, 409]);
});
test('J24 returns focus after the parent form closes', async ({ page }, info) => {
  await atParentWidths(page, 22, async (run) => {
    await viewportStep(page, info, 1, 'parent-focus-after-cancel', () => focusAfterCancel(run));
    await viewportStep(page, info, 2, 'parent-focus-after-save-delete', () => focusAfterMutation(run));
  });
});
test('J24 waits for fresh task data before allowing another edit', async ({ page }, info) => {
  await atParentWidths(page, 25, async (run) => {
    const held: { release?: () => void } = {};
    try { await viewportStep(page, info, 1, 'parent-edit-paused-during-refresh', async () => { held.release = await waitForFreshEdit(run); }); }
    finally { held.release?.(); }
    await viewportStep(page, info, 2, 'parent-edit-from-fresh-data', () => inspectFreshEdit(run));
  });
});
test('J24 keeps later records when deleting a daily task changed to one-off', async ({ page }, info) => {
  await atParentWidths(page, 28, async (run) => {
    await viewportStep(page, info, 1, 'delete-changed-one-off', () => deleteOneOffKeepsLater(run));
  });
});
test('J24 reports a refused parent save after leaving and reopens the draft', async ({ page }, info) => {
  await atParentWidths(page, 31, async (run) => {
    await viewportStep(page, info, 1, 'left-parent-save-failed', () => leftParentSaveFailed(run));
    await viewportStep(page, info, 2, 'reopen-left-parent-form', () => reopenLeftParentForm(run));
  }, true);
});
test('J24 keeps lost record details and notes after leaving a removed task', async ({ page }, info) => {
  await atParentWidths(page, 34, async (run) => {
    await viewportStep(page, info, 1, 'gone-record-while-away', () => goneRecordWhileAway(run));
    await viewportStep(page, info, 2, 'gone-note-while-away', () => goneNoteWhileAway(run));
  }, [409, 409]);
});
test('J24 shows a failed save of another day with retry and view', async ({ page }, info) => {
  for (const width of [1280, 390]) {
    const errors = consoleErrors(page); const from = errors.length;
    const day = width === 1280 ? '2027-09-13' : '2027-09-20';
    await page.clock.setFixedTime(new Date(day + 'T10:00:00+08:00')); await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
    await viewportStep(page, info, 1, 'failed-other-day-banner', () => failedOtherDayBanner({ page, day, title: `J24 37 失败 ${width}`, second: `J24 37 备注 ${width}` }));
    if (width === 390) await noHorizontalScroll(page);
    expect(errors.slice(from)).toEqual([expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED']);
  }
});
test('J24 saves chosen Chinese text while the next syllable stays open', async ({ page }, info) => {
  await atParentWidths(page, 39, async (run) => {
    await viewportStep(page, info, 1, 'ime-chosen-saved', () => imeChosenSaved(run));
  });
});
test('J24 reopens a kept edit draft on fresh 修改 without replacing the notice', async ({ page }, info) => {
  await atParentWidths(page, 42, async (run) => {
    await viewportStep(page, info, 1, 'reopen-edit-notice', () => reopenEditNotice(run));
    await viewportStep(page, info, 2, 'switch-form-keeps-text', () => switchFormKeepsText(run));
  }, true);
});
test('J24 keeps a hidden refused add form as a notice the next day', async ({ page }, info) => {
  await atParentWidths(page, 45, async (run) => { await viewportStep(page, info, 1, 'hidden-parent-refused-next-day', () => hiddenParentRefusedNextDay(run)); }, true);
});
test('J24 merges competing task notes from two devices', async ({ browser, page }, info) => {
  for (const [width, day] of [[1280, '2028-02-07'], [390, '2028-02-14']] as const) {
    await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 }); await page.goto('/today');
    await viewportStep(page, info, 1, 'two-devices-note-merge', () => runTwoDevicesNoteMerge(browser, day, width));
  }
});
test('J24 keeps one task when retrying a lost add response', async ({ page }, info) => {
  for (const [width, day] of [[1280, '2028-02-21'], [390, '2028-02-28']] as const) {
    const errors = consoleErrors(page); const from = errors.length; await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
    await viewportStep(page, info, 1, 'lost-add-answer-retry', () => runLostAddAnswerRetry(page, day, width));
    expect(errors.slice(from)).toEqual([expect.stringMatching(/^HTTP 500 \/api\/tasks/), expect.stringMatching(/^console: Failed to load resource:.*500/)]);
  }
});
test('J24 sends a reverted title after a lost edit answer', async ({ page }, info) => {
  for (const [width, day] of [[1280, '2028-03-06'], [390, '2028-03-13']] as const) {
    const errors = consoleErrors(page); await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
    await viewportStep(page, info, 1, 'revert-field-after-lost-edit', () => runRevertFieldAfterLostEdit(page, day));
    expect(errors).toEqual([500, 400].flatMap((s) => [expect.stringMatching(new RegExp(`^HTTP ${s} /api/tasks`)), expect.stringMatching(new RegExp(`^console: Failed to load resource:.*${s}`))]));
  }
});
test('J24 shows 正在保存… across tabs and restores "b" on failure', async ({ page }, info) => {
  await atParentWidths(page, 64, (run) => viewportStep(page, info, 1, 'running-notice-across-tab', () => runningNoticeAcrossTab(run)), [500, 500]);
});
test('J24 carries 601 minutes to a split task and clears when fixed', async ({ page }, info) => {
  await atParentWidths(page, 67, (run) => viewportStep(page, info, 1, 'minutes-follow-split', () => minutesFollowSplit(run)));
});
test('J24 lets the family dismiss 601 minutes after another device deletes the task', async ({ page }, info) => {
  await atParentWidths(page, 70, (run) => viewportStep(page, info, 1, 'minutes-gone-dismiss', () => minutesGoneDismiss(run)));
});
test('J24 names a failed note while the parent form covers the card', async ({ page }, info) => {
  await atParentWidths(page, 73, (run) => viewportStep(page, info, 1, 'failed-note-covered-by-form', () => failedNoteCoveredByForm(run)), true);
});
