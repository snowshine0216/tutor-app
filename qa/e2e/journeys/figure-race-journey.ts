// J11 figure-race (T107 review #7): diagram crop uploads settle cleanly without blocking reading aloud or opening a voice socket.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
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

const readWhileCropUploads = async (page: Page, opened: () => number) => {
  await expect(page.locator('.figure-card')).not.toHaveClass(/staged/);
  await expect(page.getByRole('button', { name: /^记为待复习题/ })).toBeDisabled();
  await button(page, '读题目和选项').click();
  await expect(button(page, '读题目和选项')).toBeEnabled();
  expect(opened()).toBe(0);
};

const cropSettles = async (page: Page, opened: () => number, release: () => void) => {
  release();
  await expect(page.locator('.figure-card')).toHaveClass(/staged/);
  await expect(page.getByRole('button', { name: /^记为待复习题/ })).toBeEnabled();
  expect(opened()).toBe(0);
};

const openLesson = async (page: Page, base: string) => {
  await diagramLesson(page);
  const release = await holdUploads(page);
  await page.goto(`${base}/read`);
  await pickPhoto(page, 'sheet-7.png');
  return release;
};

// The figure feature is off on the shared instance (FIGURES_ENABLED unset, the production default), so this journey runs on a
// private server with the flag explicitly on (figure-world.ts).
export const figureRace = async (page: Page, info: TestInfo) => {
  const world = await startFigureWorld({ figures: true });
  try {
    const errors = consoleErrors(page);
    await page.setViewportSize({ width: 820, height: 1180 });
    let count = 0;
    page.on('websocket', () => { count += 1; });
    const release = await openLesson(page, world.url);
    await step(page, info, 1, 'no-mic-while-crop-uploads', () => readWhileCropUploads(page, () => count));
    await step(page, info, 2, 'crop-settles-for-review', () => cropSettles(page, () => count, release));
    await page.unroute('**/api/figures');
    await page.unroute('**/api/read');
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};
