// J11 letter-blank (T112, B9): photo reading stores mistakes only, so a right first answer leaves no row in SQLite.
// First fresh world: o -> no -> p leaves /api/attempts?subject=english&size=100 completely empty.
// Control fresh world: o -> yes leaves exactly one wrong row (`student: 'o'`).
// Third fresh world: three unclear replies show the English format, Chinese format and move-on offer, then yes moves on with no row saved.
import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';
import { injectMic, sayLine } from './mic';
import { startFigureWorld, type FigureWorld } from '../figure-world';

const PHOTO = fileURLToPath(new URL('../../evals/grading/synthetic/s19-english-fills.png', import.meta.url));
const BLANK = 'Write the missing letter. s o u ____ . Have some more ____, please.';
type Attempt = { question: string; student: string; right: boolean };

const englishRows = async (page: Page, base: string): Promise<Attempt[]> => {
  const res = await page.request.get(`${base}/api/attempts?subject=english&size=100`);
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { rows?: unknown };
  expect(Array.isArray(body.rows)).toBe(true);
  return body.rows as Attempt[];
};

const lastReply = (page: Page) => page.locator('.follow-up [aria-live="polite"] > div').last();

const openBlank = async (page: Page, base: string) => {
  await page.goto(`${base}/read`);
  await page.getByLabel('想看哪一题？').fill('第3题');
  await page.locator('input[type=file]:not([capture])').setInputFiles(PHOTO);
  await expect(page.locator('.question-card .original')).toHaveText(BLANK);
  await page.getByRole('button', { name: '语音追问', exact: true }).click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
};

const sayAndExpect = async (page: Page, clip: string, text: string | RegExp) => {
  await sayLine(page, clip);
  await expect(lastReply(page)).toContainText(text);
};

const withFreshWorld = async (run: (world: FigureWorld) => Promise<void>) => {
  const world = await startFigureWorld({ figures: false });
  try {
    await run(world);
  } finally {
    await world.close();
  }
};

const confirmWrongControl = async (page: Page, world: FigureWorld) => {
  await openBlank(page, world.url);
  await sayAndExpect(page, 'check.wav', 'The blank is the letter "O". Right?');
  await sayAndExpect(page, 'thirteen.wav', 'Not quite, "o" doesn\'t fit here—the right answer is "p".');
  await page.getByRole('button', { name: '结束语音', exact: true }).click();
  expect(await englishRows(page, world.url)).toEqual([
    expect.objectContaining({ question: BLANK, student: 'o', right: false }),
  ]);
};

const offerAfterUnclear = async (page: Page, world: FigureWorld) => {
  await openBlank(page, world.url);
  await sayAndExpect(page, 'read.wav', 'Tell me like this: the blank is Z.');
  await sayAndExpect(page, 'thirteen.wav', '空格里填 Z');
  await sayAndExpect(page, 'thirteen.wav', '没关系，我们先做下一题，好吗？');
  await sayLine(page, 'thirteen.wav');
  await expect(page.locator('.question-card .original')).not.toHaveText(BLANK);
  await page.getByRole('button', { name: '结束语音', exact: true }).click();
  expect(await englishRows(page, world.url)).toEqual([]);
};

// Runs each case on a private fake server with an empty database so manual-review-receipt on the shared instance stays isolated.
export const letterBlank = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await withFreshWorld(async (world) => {
    await openBlank(page, world.url);
    await step(page, info, 1, 'ask-wrong-letter', () => sayAndExpect(page, 'thirteen.wav', 'The blank is the letter "O". Right?'));
    await step(page, info, 2, 'refuse-letter', () => sayAndExpect(page, 'thirteen.wav', 'Okay. Which letter goes in the blank?'));
    await step(page, info, 3, 'answer-right', () => sayAndExpect(page, 'thirteen.wav', 'Great job, "p" is right!'));
    await page.getByRole('button', { name: '结束语音', exact: true }).click();
    expect(await englishRows(page, world.url)).toEqual([]);
  });
  await withFreshWorld((world) => step(page, info, 4, 'confirm-wrong-letter', () => confirmWrongControl(page, world)));
  await withFreshWorld((world) => step(page, info, 5, 'offer-after-three-unclear', () => offerAfterUnclear(page, world)));
  expect(errors).toEqual([]);
};
