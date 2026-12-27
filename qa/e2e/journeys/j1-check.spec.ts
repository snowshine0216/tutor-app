// J1 Child checks a math sheet (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j1-check.md):
// /check → photo → readings → the low-confidence item is yellow ("我看到你写的是 12") → confirm → marks → 讲给我听.
import { expect, test } from '@playwright/test';
import { figuresOffResponse, consoleErrors, pickPhoto, step, viewportStep } from './steps';
import { figuresOff } from './figures-off-journey';
import { explainWithNote } from './explain-note-journey';
import { streamRead } from './stream-read-journey';

test('J1 child checks a math sheet: confirm the unsure reading, see the marks, hear the explanation', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const saves: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/attempts')) saves.push(r.url()); });

  await step(page, info, 1, 'check-page', async () => {
    await page.goto('/check');
    await expect(page.getByRole('button', { name: '开始检查' })).toBeDisabled();
  });

  await step(page, info, 2, 'photo-picked', async () => {
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.locator('.drop img')).toBeVisible();
  });

  await step(page, info, 3, 'readings', async () => {
    await figuresOffResponse(page, '/api/grade', () => page.getByRole('button', { name: '开始检查' }).click());
    await expect(page.locator('.items .it')).toHaveCount(5);
    const unsure = page.locator('.it.unsure');
    await expect(unsure).toHaveCount(1); // only 7 + 6, read at confidence 0.6, asks her to confirm
    await expect(unsure).toContainText('我看到你写的是');
    await expect(unsure.getByRole('textbox')).toHaveValue('12');
  });

  await step(page, info, 4, 'marks', async () => {
    expect(saves).toEqual([]);
    await expect(page.locator('.it.ok, .it.bad, .it.blank, .stamp, .mark[aria-label]')).toHaveCount(0);
    await expect(page.locator('.it .mark')).toHaveText(['1', '2', '3', '4', '5']);
    const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 4 / 5 题')).toBeVisible();
    const saved = await saving; // side effect: her attempts are stored only after she confirmed (SPEC §4.1)
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual({ saved: 5 });
    const wrong = page.locator('.it.bad');
    await expect(wrong).toHaveCount(1);
    await expect(wrong).not.toContainText('应该是 13');
    await expect(wrong.locator('.calc-tag')).toBeVisible(); // the calculator re-checked it
  });

  await hearWritten(page, info);
  expect(errors).toEqual([]);
});

const hearWritten = (page: import('@playwright/test').Page, info: import('@playwright/test').TestInfo) =>
  step(page, info, 5, 'explanation', async () => {
    const spoken = page.waitForResponse((r) => r.url().endsWith('/api/speak') && r.request().method() === 'POST', { timeout: 5000 });
    await page.locator('.it.bad').getByRole('button', { name: '讲给我听' }).click();
    await expect(page.locator('.it.bad .ex')).toContainText('凑成 10');
    await expect(page.locator('.it.bad')).toContainText('应该是 13');
    const audio = await spoken;
    expect(audio.status()).toBe(200);
    expect((await audio.body()).length).toBeGreaterThan(0);
  });

test('J1 B12 confirmation gates homework writes and the dashboard retains the calculator result', async ({ page }, info) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/check');
    await pickPhoto(page, 'sheet-1.png');
    await page.getByRole('button', { name: '开始检查', exact: true }).click();
    await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
    const before = (await (await page.request.get('/api/attempts?source=homework&size=100')).json()).rows;
    await viewportStep(page, info, 6, 'unconfirmed', async () => {
      await expect(page.locator('.it.bad')).toHaveCount(0);
      expect((await (await page.request.get('/api/attempts?source=homework&size=100')).json()).rows).toEqual(before);
    });
    const saving = page.waitForResponse(r => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '都对，开始批改', exact: true }).click();
    expect((await saving).status()).toBe(200);
    await expect(page.locator('.it.bad .calc-tag')).toBeVisible();
    await viewportStep(page, info, 7, 'confirmed-dashboard', async () => {
      await page.getByRole('tab', { name: '家长', exact: true }).click();
      const history = await (await page.request.get('/api/attempts?source=homework&size=100')).json();
      expect(history.rows.filter((r: { question: string }) => r.question === '7 + 6 =')).toEqual([
        expect.objectContaining({ student: '12', correct: '13', right: false }),
      ]);
      const row = page.locator('.history .mist').filter({ hasText: '7 + 6 =' });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('她写的 12');
      await expect(row).toContainText('应该是 13');
      await page.reload();
      await expect(row).toHaveCount(1);
      await page.screenshot({ path: info.outputPath(`homework-dashboard-${width}.png`), fullPage: true });
    });
  }
});

// T108: the original-figure feature is off by default (FIGURES_ENABLED). A diagram sheet is checked, confirmed and saved with
// no crop preview, no staging request and no 配图 text; the steps live in figures-off-journey.ts (private flag-off server).
test('J1 figures-off: a diagram sheet shows no crop preview, stages nothing and saves no figure while FIGURES_ENABLED is off', async ({ page }, info) => {
  await figuresOff(page, info);
});

// T111 (F08): the explanation of a wrong item gets the note the model picked for it (steps in explain-note-journey.ts).
test('J1 explanation note: 讲给我听 gets the saved note the model picks for that question', async ({ page }, info) => {
  await explainWithNote(page, info);
});

// T125: streamed read-aloud starts playing before the held fake-server response completes, and returns to idle after release.
test('J1 stream-read: held clip plays before response completes and returns to idle after end', ({ page }, info) => streamRead(page, info));
