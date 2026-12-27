// J1 explanation note (F08, T111): the model is asked which of her saved notes fits (scripted:
// fixtures/replies/note-pick.json names note 1) once she confirms the reading, and 讲给我听 shows the explanation made with that
// note. Note 1 is one the keyword search does not choose for this question; it would choose note 2. A private server,
// so the only saved notes are the two added here.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { startFigureWorld } from '../figure-world';
import { BY_SEARCH, PICKED } from './explain-notes';

type Call = { ok: boolean; prompt: string };

const callsOf = async (page: Page, base: string, purpose: string): Promise<Call[]> => {
  const { rows } = await (await page.request.get(`${base}/api/trace`)).json() as { rows: Array<{ id: number; purpose: string; ok: boolean }> };
  return Promise.all(rows.filter((r) => r.purpose === purpose)
    .map(async (r) => ({ ok: r.ok, ...await (await page.request.get(`${base}/api/trace/${r.id}`)).json() as { prompt: string } })));
};

// One pick and one explanation so far, and the explanation was given the picked note alone.
const checkCalls = async (page: Page, base: string) => {
  await expect.poll(async () => (await callsOf(page, base, 'explain')).length).toBe(1);
  const picks = await callsOf(page, base, 'note-pick');
  expect(picks.map((c) => c.ok)).toEqual([true]); // one call for the one wrong question
  for (const offered of [PICKED.topic, BY_SEARCH.topic]) expect(picks[0].prompt).toContain(offered);
  const [explained] = await callsOf(page, base, 'explain');
  expect(explained.prompt).toContain(PICKED.note);
  expect(explained.prompt).not.toContain(BY_SEARCH.note);
};

const grade = async (page: Page, base: string) => {
  await page.goto(`${base}/check`);
  await pickPhoto(page, 'sheet-1.png');
  await page.getByRole('button', { name: '开始检查', exact: true }).click();
  await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
};

const hearExplanation = async (page: Page) => {
  await page.locator('.it.bad').getByRole('button', { name: '讲给我听' }).click();
  await expect(page.locator('.it.bad .ex')).toContainText('凑成 10');
};

const run = async (page: Page, info: TestInfo, base: string) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/check/talk/start')) asked.push(r.url()); });
  for (const note of [PICKED, BY_SEARCH]) expect((await page.request.post(`${base}/api/knowledge`, { data: note })).status()).toBe(200);
  await step(page, info, 8, 'note-picked-before-talk', async () => {
    await grade(page, base);
    expect(await callsOf(page, base, 'explain')).toEqual([]);
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await checkCalls(page, base); // prepared before she taps the talk
  });
  await step(page, info, 8, 'explanation-with-note', async () => {
    await hearExplanation(page);
    await checkCalls(page, base); // no second pick or explanation
    expect(asked).toHaveLength(1);
  });
};

export const explainWithNote = async (page: Page, info: TestInfo) => {
  const world = await startFigureWorld({ figures: false });
  try {
    const errors = consoleErrors(page);
    await run(page, info, world.url);
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};
