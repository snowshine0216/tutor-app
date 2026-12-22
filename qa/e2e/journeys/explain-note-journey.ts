// J1 explanation note (F08, T111): 听讲解 asks the model which of her saved notes fits (scripted: fixtures/replies/note-pick.json),
// and the explanation prompt carries that note whole. A private server, so the only saved note is the one added here.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { startFigureWorld } from '../figure-world';

const NOTE = { subject: 'math', topic: '凑十法', note: '看大数，分小数，先凑成十。', state: 'learned' };

const callsOf = async (page: Page, base: string) => {
  const { rows } = await (await page.request.get(`${base}/api/trace`)).json() as { rows: Array<{ id: number; purpose: string; ok: boolean }> };
  return async (purpose: string) => Promise.all(rows.filter((r) => r.purpose === purpose)
    .map(async (r) => ({ ok: r.ok, ...await (await page.request.get(`${base}/api/trace/${r.id}`)).json() as { prompt: string } })));
};

const hearExplanation = async (page: Page, base: string) => {
  await page.goto(`${base}/check`);
  await pickPhoto(page, 'sheet-1.png');
  await page.getByRole('button', { name: '开始检查', exact: true }).click();
  await page.getByRole('button', { name: '都对，开始批改' }).click();
  await page.locator('.it.bad').getByRole('button', { name: '听讲解' }).click();
  await expect(page.locator('.it.bad .ex')).toContainText('凑成 10');
};

const checkCalls = async (page: Page, base: string) => {
  const calls = await callsOf(page, base);
  const picks = await calls('note-pick');
  expect(picks.map((c) => c.ok)).toEqual([true]); // one call for the one wrong question
  expect(picks[0].prompt).toContain(NOTE.topic);
  const [explained] = await calls('explain');
  expect(explained.prompt).toContain(NOTE.note);
};

export const explainWithNote = async (page: Page, info: TestInfo) => {
  const world = await startFigureWorld({ figures: false });
  try {
    const errors = consoleErrors(page);
    expect((await page.request.post(`${world.url}/api/knowledge`, { data: NOTE })).status()).toBe(200);
    await step(page, info, 8, 'explanation-with-note', async () => {
      await hearExplanation(page, world.url);
      await checkCalls(page, world.url);
    });
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};
