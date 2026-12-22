// J11 figure-race (T107 review #7): automatic listening waits for the question's diagram crop.
// The upload response is held; the page reads the question aloud, but no socket opens until the crop settles, and then
// exactly one does. (That the held crop is linked to the attempt is proved server side, backend/src/figures/pending.test.ts:
// UNPROVEN in the browser.)
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic } from './mic';
import { startFigureWorld } from '../figure-world';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const diagramLesson = async (page: Page) => {
  await page.route('**/api/read', async (route) => {
    const lesson = await (await route.fetch()).json();
    const figure = { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.3 }] };
    await route.fulfill({ json: { ...lesson, points: [], questions: lesson.questions.slice(0, 1).map((q: object) => ({ ...q, figure })) } });
  });
};

const holdUploads = async (page: Page): Promise<() => void> => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((ok) => { release = ok; });
  await page.route('**/api/figures', async (route) => { const response = await route.fetch(); await held; await route.fulfill({ response }); });
  return () => release();
};

const noMicWhileCropUploads = async (page: Page, opened: () => number) => {
  await expect(page.locator('.figure-card')).not.toHaveClass(/staged/);
  await button(page, '读题目和选项').click();
  await page.waitForTimeout(1500); // the read-aloud has completed by now (fake speech); the crop is still outstanding
  expect(opened()).toBe(0);
  await expect(button(page, '结束语音')).toHaveCount(0);
};

const micOnceAfterCropSettles = async (page: Page, opened: () => number, release: () => void) => {
  release();
  await expect(page.locator('.figure-card')).toHaveClass(/staged/);
  await expect(button(page, '结束语音')).toBeVisible();
  await expect.poll(opened).toBe(1);
  await page.waitForTimeout(500);
  expect(opened()).toBe(1); // exactly once
};

const openLesson = async (page: Page, base: string) => {
  await diagramLesson(page);
  const release = await holdUploads(page);
  await page.goto(`${base}/read`);
  await pickPhoto(page, 'sheet-7.png');
  await page.getByLabel(/自动模式/).check();
  return release;
};

// The figure feature is off on the shared instance (FIGURES_ENABLED unset, the production default), so this journey runs on a
// private server with the flag explicitly on (figure-world.ts).
export const figureRace = async (page: Page, info: TestInfo) => {
  const world = await startFigureWorld({ figures: true });
  try {
    const errors = consoleErrors(page);
    await injectMic(page);
    await page.setViewportSize({ width: 820, height: 1180 });
    let count = 0;
    page.on('websocket', () => { count += 1; });
    const release = await openLesson(page, world.url);
    await step(page, info, 1, 'no-mic-while-crop-uploads', () => noMicWhileCropUploads(page, () => count));
    await step(page, info, 2, 'mic-once-after-crop-settles', () => micOnceAfterCropSettles(page, () => count, release));
    await page.unroute('**/api/figures');
    await page.unroute('**/api/read');
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};
