import { expect } from '@playwright/test';
import { add, card, noteBox, open } from './j20-child';
import { at, choose, confirmSave, field, form, openEdit, parent, select, type Run } from './j20-parent';

const banner = (page: Run['page']) => page.locator('.today-unsaved');

const holdPatch = async (page: Run['page'], id: string) => {
  const gate: { release?: () => void; arrived: boolean } = { arrived: false };
  const wait = new Promise<void>((resolve) => { gate.release = resolve; });
  await page.route(`**/api/tasks/${id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    gate.arrived = true;
    await wait;
    return route.fulfill({ status: 500, json: {} });
  }, { times: 1 });
  return { arrived: () => gate.arrived, release: () => gate.release?.() };
};

const typeViaIme = async (page: Run['page']) => {
  const cdp = await page.context().newCDPSession(page);
  for (const word of ['今天', '我和', '妈妈', '去公园']) {
    await cdp.send('Input.imeSetComposition', { text: 'pin', selectionStart: 3, selectionEnd: 3 });
    await page.waitForTimeout(120);
    await cdp.send('Input.insertText', { text: word });
    await page.waitForTimeout(120);
  }
  await cdp.send('Input.imeSetComposition', { text: 'ta', selectionStart: 2, selectionEnd: 2 });
};

export const imeChosenSaved = async (run: Run) => {
  const { page } = run;
  await add(page, run.title, 'none', run.day);
  await page.goto('/today');
  await open(page, run.title);
  await noteBox(page, run.title).click();
  await typeViaIme(page);
  await page.waitForTimeout(800);
  await expect(card(page, run.title).getByRole('status')).toHaveText('');
  await expect(noteBox(page, run.title)).toHaveValue('今天我和妈妈去公园ta');
  await page.reload();
  await open(page, run.title);
  await expect(noteBox(page, run.title)).toHaveValue('今天我和妈妈去公园');
};

const failEditAndLeave = async (run: Run, id: string, keptDetail: string) => {
  const { page } = run;
  await openEdit(page, run.title);
  await field(page, '说明（可不填）').fill(keptDetail);
  const gate = await holdPatch(page, id);
  await choose(page, '保存');
  await expect.poll(gate.arrived).toBe(true);
  await select(run, 1);
  gate.release();
  await expect(banner(page)).toContainText(`「${run.title}」没有保存好。`);
};

export const reopenEditNotice = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'daily', run.day, at(run, 2));
  await page.goto('/today');
  await parent(page);
  const keptDetail = '第三单元生字，每个写两遍';
  await failEditAndLeave(run, id, keptDetail);
  await select(run, 0);
  await openEdit(page, run.title);
  await expect(field(page, '说明（可不填）')).toHaveValue(keptDetail);
  await expect(form(page).getByRole('status')).toHaveText('上次没保存好的内容还在这里。');
  await field(page, '科目').selectOption('chinese');
  await choose(page, '保存');
  await confirmSave(page);
  await expect(banner(page)).toHaveCount(0);
};
