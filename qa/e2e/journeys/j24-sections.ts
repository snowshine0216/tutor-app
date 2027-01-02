import { expect, type Page, type TestInfo } from '@playwright/test';
import { addDays } from '../../../web/src/today/days';
import { add, button, card, expandDone, mark, noHorizontalScroll } from './j24-child';
import { consoleErrors, viewportStep } from './steps';

const section = (page: Page, name: string) => page.locator('section.today-section').filter({ has: page.locator('.today-section-title', { hasText: name }) });
const secToggle = (page: Page, name: string) => section(page, name).locator('.today-section-toggle');
const titlesIn = (page: Page, name: string) => section(page, name).locator('article h3').allInnerTexts();

const moveOntoTarget = async (page: Page, target: ReturnType<Page['locator']>, yFrac: number) => {
  const vh = page.viewportSize()?.height ?? 844;
  for (let i = 0; i < 4; i += 1) {
    const t = await target.boundingBox();
    if (!t) throw new Error('missing target bounding box');
    const aimY = t.y + t.height * yFrac;
    const clampedY = Math.min(Math.max(aimY, 20), vh - 20);
    await page.mouse.move(t.x + t.width / 2, clampedY, { steps: 8 });
    if (aimY >= 64 && aimY <= vh - 64) return;
    await page.waitForTimeout(250);
  }
  const end = await target.boundingBox();
  if (end) await page.mouse.move(end.x + end.width / 2, end.y + end.height * yFrac, { steps: 4 });
};

const pointerDrag = async (page: Page, handle: ReturnType<Page['locator']>, target: ReturnType<Page['locator']>, yFrac = 0.2) => {
  await handle.scrollIntoViewIfNeeded();
  const h = await handle.boundingBox();
  if (!h) throw new Error('missing drag bounding box');
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await moveOntoTarget(page, target, yFrac);
  await page.mouse.up();
};

const setupAlpha = async (page: Page, day: string, tag: string) => {
  const endDay = addDays(day, 1);
  for (const name of [`${tag}Zebra`, `${tag}Alpha`, `${tag}口算10`, `${tag}口算2`]) {
    await add(page, name, 'daily', day, endDay);
  }
  await page.goto('/today');
  await expect(section(page, '待完成')).toBeVisible();
};

const checkAlphaOrder = async (page: Page, day: string, tag: string) => {
  await setupAlpha(page, day, tag);
  await expect.poll(async () => (await titlesIn(page, '待完成')).filter((t) => t.startsWith(tag))).toEqual([
    `${tag}口算2`, `${tag}口算10`, `${tag}Alpha`, `${tag}Zebra`,
  ]);
};

const verifySecondDoneCollapses = async (page: Page, second: string) => {
  await mark(page, second).click();
  await expect(secToggle(page, '已完成')).toHaveAttribute('aria-expanded', 'false');
  await expect(secToggle(page, '已完成')).toContainText('(2)');
  await expandDone(page);
  await mark(page, second, true).click();
};

const checkDoneCollapseUndo = async (page: Page, tag: string) => {
  const first = `${tag}口算2`;
  await mark(page, first).click();
  await expect(secToggle(page, '已完成')).toHaveAttribute('aria-expanded', 'false');
  await expect(secToggle(page, '已完成')).toContainText('(1)');
  await secToggle(page, '待完成').click();
  await expect(secToggle(page, '待完成')).toHaveAttribute('aria-expanded', 'false');
  await secToggle(page, '待完成').click();
  await expandDone(page);
  await expect(section(page, '已完成').getByRole('heading', { name: first })).toBeVisible();
  await verifySecondDoneCollapses(page, `${tag}口算10`);
  await page.reload();
  await expect(secToggle(page, '已完成')).toHaveAttribute('aria-expanded', 'false');
  await expandDone(page);
  await mark(page, first, true).click();
  await expect(section(page, '已完成')).toHaveCount(0);
  await expect(section(page, '待完成').getByRole('heading', { name: first })).toBeVisible();
};

const createSectionUi = async (page: Page, name: string) => {
  await button(page, '＋ 添加分区').click();
  const form = page.getByRole('form', { name: '添加分区' });
  await form.getByRole('textbox', { name: '分区名称' }).fill(name);
  await form.getByRole('button', { name: '保存' }).click();
  await expect(section(page, name)).toBeVisible();
};

const addTaskInSection = async (page: Page, secName: string, taskName: string, endDay: string) => {
  await button(page, `在「${secName}」添加任务`).click();
  const form = page.getByRole('form', { name: '添加任务' });
  await form.getByRole('textbox', { name: '任务' }).fill(taskName);
  await form.getByRole('button', { name: '每天' }).click();
  await form.getByLabel('到哪天为止（可不填）').fill(endDay);
  await form.getByRole('button', { name: '保存' }).click();
  await expect(section(page, secName).getByRole('heading', { name: taskName })).toBeVisible();
};

const verifySectionDoneUncheck = async (page: Page, secName: string, taskName: string) => {
  await mark(page, taskName).click();
  await expect(secToggle(page, '已完成')).toHaveAttribute('aria-expanded', 'false');
  await secToggle(page, secName).click();
  await expect(secToggle(page, secName)).toHaveAttribute('aria-expanded', 'false');
  await expandDone(page);
  await expect(section(page, '已完成').getByRole('heading', { name: taskName })).toBeVisible();
  await mark(page, taskName, true).click();
  await expect(secToggle(page, secName)).toHaveAttribute('aria-expanded', 'true');
  await expect(section(page, secName).getByRole('heading', { name: taskName })).toBeVisible();
};

const checkCustomCrud = async (page: Page, day: string, tag: string) => {
  const c1 = `${tag}晨读`;
  const c2 = `${tag}晚练`;
  const renamed = `${tag}早间`;
  const taskName = `${tag}早读`;
  await button(page, '家长：添加和修改').click();
  await createSectionUi(page, c1);
  await createSectionUi(page, c2);
  await addTaskInSection(page, c1, taskName, addDays(day, 1));
  await verifySectionDoneUncheck(page, c1, taskName);
  await renameAndReload(page, day, c1, renamed, taskName);
};

const renameAndReload = async (page: Page, _day: string, oldName: string, newName: string, taskName: string) => {
  await button(page, `重命名分区：${oldName}`).click();
  const form = page.getByRole('form', { name: `重命名分区：${oldName}` });
  await form.getByRole('textbox', { name: '分区名称' }).fill(newName);
  await form.getByRole('button', { name: '保存' }).click();
  await expect(section(page, newName)).toBeVisible();
  await page.reload();
  await expect(section(page, newName).getByRole('heading', { name: taskName })).toBeVisible();
};

const alphaBeforeK2 = async (page: Page, alpha: string, k2: string) => {
  const list = await titlesIn(page, '待完成');
  return list.indexOf(alpha) !== -1 && list.indexOf(alpha) < list.indexOf(k2);
};

const checkDragPersist = async (page: Page, tag: string) => {
  const alpha = `${tag}Alpha`;
  const k2 = `${tag}口算2`;
  const zebra = `${tag}Zebra`;
  const empty = `${tag}晚练`;
  await pointerDrag(page, card(page, alpha).locator('.today-drag-handle'), card(page, k2), 0.15);
  await expect.poll(() => alphaBeforeK2(page, alpha, k2)).toBe(true);
  await pointerDrag(page, card(page, zebra).locator('.today-drag-handle'), section(page, empty), 0.5);
  await expect(section(page, empty).getByRole('heading', { name: zebra })).toBeVisible();
  await page.reload();
  await expect.poll(() => alphaBeforeK2(page, alpha, k2)).toBe(true);
  await expect(section(page, empty).getByRole('heading', { name: zebra })).toBeVisible();
  await button(page, '后一天 ›').click();
  await expect.poll(() => alphaBeforeK2(page, alpha, k2)).toBe(true);
  await expect(section(page, empty).getByRole('heading', { name: zebra })).toBeVisible();
};

const deleteSectionUi = async (page: Page, name: string) => {
  await button(page, `删除分区：${name}`).click();
  const group = page.getByRole('group', { name: `删除分区：${name}` });
  await expect(group).toContainText(`删除分区「${name}」？里面的任务会回到待完成，记录不会丢失。`);
  await group.getByRole('button', { name: '确定删除' }).click();
  await expect(section(page, name)).toHaveCount(0);
};

const checkDeleteSectionReturns = async (page: Page, tag: string) => {
  await button(page, '家长：添加和修改').click();
  await deleteSectionUi(page, `${tag}早间`);
  await expect(section(page, '待完成').getByRole('heading', { name: `${tag}早读` })).toBeVisible();
  await deleteSectionUi(page, `${tag}晚练`);
  await expect(section(page, '待完成').getByRole('heading', { name: `${tag}Zebra` })).toBeVisible();
};

const runOneViewport = async (page: Page, info: TestInfo, width: number, day: string) => {
  const tag = `S${width}`;
  const errors = consoleErrors(page);
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
  await viewportStep(page, info, 1, 'sections-alpha-order', () => checkAlphaOrder(page, day, tag));
  await viewportStep(page, info, 2, 'sections-done-collapse-undo', () => checkDoneCollapseUndo(page, tag));
  await viewportStep(page, info, 3, 'sections-custom-crud', () => checkCustomCrud(page, day, tag));
  await viewportStep(page, info, 4, 'sections-drag-persist', () => checkDragPersist(page, tag));
  await checkDeleteSectionReturns(page, tag);
  if (width === 390) await noHorizontalScroll(page);
  expect(errors).toEqual([]);
};

export const runJ24Sections = async (page: Page, info: TestInfo) => {
  await runOneViewport(page, info, 1280, '2028-11-06');
  await runOneViewport(page, info, 390, '2028-11-13');
};
