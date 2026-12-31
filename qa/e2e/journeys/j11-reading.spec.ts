import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, sheet } from './steps';
import { figureRace } from './figure-race-journey';
import { manualReviewReceipt } from './manual-review-journey';
import { photoReading } from './j11-photo-reading';
import { englishMathJourney } from './reading-math-journey';
import { readingNotesJourney } from './reading-notes-journey';
import { notesOnlyReading } from './notes-page-journey';
import { slowReadingPhoto } from './photo-resilience';
import { twoPassagesJourney } from './two-passages-journey';

test('J11 read a photo without keywords, manually save mistakes, toggle video, review a saved word', ({ page }, info) => photoReading(page, info));

// Pending read-aloud must be visible and cannot submit another paid request.
test('J11 pending reading shows progress and blocks duplicate taps on desktop and phone', async ({ page }, info) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/read'); await pickPhoto(page, 'sheet-7.png');
    await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
    let calls = 0;
    let handled: () => void = () => {};
    const finished = new Promise<void>(resolve => { handled = resolve; });
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/speak', async route => {
      calls += 1;
      await pending;
      await route.abort();
      handled();
    });
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect(page.getByRole('button', { name: '正在准备朗读…', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '请稍等…', exact: true }).first()).toBeDisabled();
    await expect.poll(() => calls).toBe(1);
    await page.screenshot({ path: `${info.outputDir}/pending-${width}.png`, fullPage: true });
    release();
    await finished;
    await page.unroute('**/api/speak');
  }
});
test('J11 English math starts with the printed English and photo connection failures are explicit', ({ page }) => englishMathJourney(page));
test('J11 figure-race: reading aloud works while the diagram crop uploads and settles cleanly', ({ page }, info) => figureRace(page, info));
test('J11 replacing photo A with photo B and back to A while A speech is delayed keeps B controls responsive across desktop, tablet and phone', async ({ page }, info) => {
  const errors = consoleErrors(page);
  for (const width of [1280, 820, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/read');

    // Identify Photo A vs Photo B from the actual uploaded image payload (never by call count).
    let firstImageHash = '';
    let seq = 0;
    await page.route('**/api/read', async (route) => {
      seq += 1;
      const body = route.request().postDataJSON() as { image?: string };
      const img = body?.image ?? '';
      if (!firstImageHash) firstImageHash = img;
      const isB = img !== firstImageHash;
      await route.fulfill({
        json: {
          id: `lesson-${width}-${seq}`,
          subject: 'english',
          points: [],
          questions: [{
            n: 1,
            label: '1',
            sentence: isB ? 'Photo B: Write the missing letter. s o u ____ .' : 'Photo A: Can I have some water?',
            meaning: isB ? '补全单词 soup' : '请问可以给我点水吗？',
            prompt: '请回答？',
            keywords: [],
            options: [],
          }],
        },
      });
    });

    let releaseA: () => void = () => {};
    const holdA = new Promise<void>((resolve) => { releaseA = resolve; });
    const spokenTexts: string[] = [];
    await page.route('**/api/speak', async (route) => {
      const body = route.request().postDataJSON() as { text?: string };
      const text = body?.text ?? '';
      spokenTexts.push(text);
      if (text.includes('Photo A')) {
        await holdA;
        await route.abort();
        return;
      }
      await route.continue();
    });

    // Upload Photo A and trigger its delayed /api/speak request
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.locator('.question-card .original')).toHaveText('Photo A: Can I have some water?');
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect(page.getByRole('button', { name: '正在准备朗读…', exact: true })).toBeDisabled();
    await expect.poll(() => spokenTexts.some((t) => t.includes('Photo A'))).toBe(true);

    // Replace with Photo B on the same mounted page while A's /api/speak is still held, and PLAY Photo B!
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.locator('.question-card .original')).toHaveText('Photo B: Write the missing letter. s o u ____ .');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect.poll(() => spokenTexts.some((t) => t.includes('Photo B'))).toBe(true);
    await expect(page.locator('.bubble')).toContainText('Photo B: Write the missing letter');
    await page.screenshot({ path: info.outputPath(`replace-a-to-b-${width}.png`), fullPage: true });

    // Releasing A's stale request does not alter B's UI, bubble or controls
    releaseA();
    await page.waitForTimeout(100);
    await expect(page.locator('.question-card .original')).toHaveText('Photo B: Write the missing letter. s o u ____ .');
    await expect(page.locator('.bubble')).toContainText('Photo B: Write the missing letter');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();

    // Replace back with Photo A (A -> B -> A) and verify same-file re-selection via camera input works too
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.locator('.question-card .original')).toHaveText('Photo A: Can I have some water?');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();
    await page.locator('input[type=file][capture]').setInputFiles(sheet('sheet-7.png'));
    await expect(page.locator('.question-card .original')).toHaveText('Photo A: Can I have some water?');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();

    await page.unroute('**/api/speak');
    await page.unroute('**/api/read');
  }
  expect(errors).toEqual([]);
});
const leaveMidUpload = async (page: import('@playwright/test').Page) => {
  let releaseRead: () => void = () => {};
  const holdRead = new Promise<void>((resolve) => { releaseRead = resolve; });
  let blockedOnce = false;
  await page.route('**/api/read', async (route) => {
    if (blockedOnce) return route.continue();
    blockedOnce = true;
    await holdRead;
    await route.abort();
  });
  await pickPhoto(page, 'sheet-7.png');
  await expect(page.getByText('正在读题目和选项…')).toBeVisible();
  await page.getByRole('tab', { name: '练一练' }).click();
  await page.getByRole('tab', { name: '拍照读题' }).click();
  releaseRead();
  await expect(page.getByText('正在读题目和选项…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '重新识别', exact: true })).toBeEnabled();
  await page.unroute('**/api/read');
};

const recoverFromReadTimeout = async (page: import('@playwright/test').Page) => {
  let timedOutOnce = false;
  await page.route('**/api/read', async (route) => {
    if (timedOutOnce) return route.continue();
    timedOutOnce = true;
    await route.abort('timedout');
  });
  await page.getByRole('button', { name: '重新识别', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: '重新识别', exact: true }).click();
  await expect(page.getByRole('button', { name: '学会了，看题目', exact: true })).toBeVisible();
  await page.unroute('**/api/read');
};

test('J11 F5: leaving mid-upload restores controls on return and retry recovers from timeout', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/read');
  await leaveMidUpload(page);
  await recoverFromReadTimeout(page);
  expect(errors.filter((e) => !e.includes('net::ERR_TIMED_OUT'))).toEqual([]);
});

test('J11 failed review save never implies success', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/read');
  await page.locator('input[type=file]:not([capture])').setInputFiles(fileURLToPath(new URL('../../evals/grading/synthetic/s19-english-fills.png', import.meta.url)));
  await page.locator('button.q-row').first().click();
  await expect(page.locator('.question-card .original')).toContainText('Can I have some water');

  // Failed /api/read/review must show alert and never pretend success
  await page.route('**/api/read/review', (route) => route.fulfill({ status: 500, json: { error: 'db fail' } }));
  await page.getByRole('button', { name: /^记为待复习题/ }).click();
  await expect(page.locator('.study-later').getByRole('alert')).toContainText('没能记下来');
  await expect(page.locator('.study-later')).not.toContainText('生成练习单');
  await page.unroute('**/api/read/review');
});

// reading.receipt.source: each scenario owns a question no earlier journey touched, so attempts are counted exactly.
test('J11 manual-review-receipt', ({ page }, info) => manualReviewReceipt(page, info));
test('J11 reading-notes: photo call has no saved notes', ({ page }, info) => readingNotesJourney(page, info));
test('J11 a slow full worksheet keeps progress visible and returns a partial page', async ({ page }, info) => {
  await slowReadingPhoto(page, info);
  await expect(page.getByText('第 24 题我没读清楚。', { exact: false })).toBeVisible();
});
test('J11 notes-only page shows study notes one by one with no question UI', ({ page }, info) => notesOnlyReading(page, info));

test('J11 reload then read both numbered passages', ({ page }, info) => twoPassagesJourney(page, info));
