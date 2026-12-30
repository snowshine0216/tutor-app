import { expect, type Page } from '@playwright/test';
import { injectMic } from './mic';
import { mark, nonChatPlaybacksSince } from './next-listen';
import { consoleErrors } from './steps';

const LONG = 'Look carefully at the big colourful classroom picture and choose the best sentence for the blank space in the story.';

type FakeQ = { n: number; label: string; sentence: string; meaning: string; prompt: string; keywords: []; options: string[] };
const q = (n: number, label: string, sentence: string): FakeQ => ({
  n, label, sentence, meaning: `HIDDEN_${n}`, prompt: '试试看', keywords: [], options: ['A. cat', 'B. dog'],
});

export const fullLesson = {
  id: 'j23-whole',
  subject: 'english',
  points: [{ text: 'Key Point: Read every word carefully.', explain: '先读知识点，再选题目。' }],
  questions: [
    q(1, '1', 'Draw a line from each word to what it means.'),
    q(2, '2(1)', 'Look at the picture. Which animal can swim very fast?'),
    q(3, '2(2)', 'Look at the picture. Which animal can fly very high?'),
    q(4, '3', 'What is your favourite colour?'),
    q(5, '4', LONG),
    q(6, '5', 'How many apples are on the table?'),
    q(7, '6', 'Where is the red pencil?'),
    q(8, '7', 'Who is reading a book in the library?'),
    q(9, '9', 'Read the sign and choose the right meaning.'),
    q(10, '10', 'Complete the sentence with am, is or are.'),
    q(11, '11', 'Which word sounds like cat?'),
    q(12, '12', 'Look at the clock and say the time.'),
    q(13, '13', 'Count the blue stars in the box.'),
    q(14, '14', 'Write one polite sentence to ask for water.'),
  ],
  skipped: ['8'],
};

export const closeupLesson = {
  id: 'j23-closeup',
  subject: 'english',
  points: [],
  questions: [q(1, '8', 'Spell the missing word for the sunny weather.')],
  skipped: [],
};

export const singleLesson = {
  id: 'j23-single',
  subject: 'english',
  points: [],
  questions: [q(1, '1', 'Only one question on this page.')],
  skipped: [],
};

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const list = (page: Page) => page.getByRole('region', { name: '题目列表' });
export const noOverflow = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

export const setupPage = async (page: Page, width: number, state: { mode: string; reads: number }) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width, height: 844 });
  await page.route('**/api/read', (route) => {
    state.reads += 1;
    if (state.mode === 'fail') return route.fulfill({ status: 500, json: { error: 'boom' } });
    if (state.mode === 'closeup') return route.fulfill({ json: closeupLesson });
    if (state.mode === 'single') return route.fulfill({ json: singleLesson });
    return route.fulfill({ json: fullLesson });
  });
  return errors;
};

const ERR_READ_500 = [
  'HTTP 500 /api/read',
  expect.stringMatching(/^console: Failed to load resource:.*500/),
];

export const finishErrors = (errors: string[]) => {
  expect(errors).toEqual(ERR_READ_500);
};

const holdSpeakFor = async (page: Page, needle: string) => {
  let release: () => void = () => undefined;
  let markSeen: () => void = () => undefined;
  const hold = new Promise<void>((r) => { release = r; });
  const seen = new Promise<void>((r) => { markSeen = r; });
  await page.route('**/api/speak', async (route) => {
    if (!String(route.request().postData() ?? '').includes(needle)) return route.continue();
    markSeen();
    await hold;
    await route.continue().catch(() => undefined);
  });
  return { seen, release };
};

export const backStopsAudio = async (page: Page) => {
  const held = await holdSpeakFor(page, 'Read the sign');
  const from = await mark(page);
  await list(page).getByRole('button', { name: /第 9 题/ }).click();
  await held.seen;
  await button(page, '上一步').click();
  await expect(page.locator('.question-card .original')).toHaveText('Who is reading a book in the library?');
  held.release();
  await page.waitForTimeout(400);
  expect(await nonChatPlaybacksSince(page, from)).toEqual([]);
  await page.unroute('**/api/speak');
  await button(page, '回到题目列表').click();
};

export const askFollowUp24 = async (page: Page) => {
  await list(page).getByRole('button', { name: /第 24 题/ }).click();
  await expect(page.locator('.question-card .original')).toHaveText('Read each word on the last question carefully.');
  const askRes = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/read/ask');
  await page.getByLabel('继续提问').fill('each 是什么意思？');
  await button(page, '提问').click();
  const res = await askRes;
  expect(res.status()).toBe(200);
  expect(res.request().postDataJSON().order).toHaveLength(24);
  await expect(page.getByText('each 是每一个。你能指指每一个单词吗？')).toBeVisible();
};
