import { expect, type Page, type TestInfo } from '@playwright/test';
import { addTask, button, noSideScroll, rangeSummary, tapSizesOk } from './j27-helpers';
import { sheet, step } from './steps';

const checkFormOverZoom = async (page: Page, draftText: string, narrow: boolean) => {
  await button(page, '家长：添加和修改').click();
  await button(page, '＋ 添加任务').click();
  const title = page.getByPlaceholder('例如：口算练习 1 页');
  await title.fill(draftText);
  await button(page, '周').click();
  await button(page, '月').click();
  if (narrow) await noSideScroll(page);
  await button(page, '日').click();
  await expect(title).toHaveValue(draftText);
  await button(page, '取消').click();
  await button(page, '改好了').click();
};

const checkPlusZoomAndFocus = async (page: Page, narrow: boolean) => {
  await button(page, '月').click();
  if (narrow) { await noSideScroll(page); await tapSizesOk(page); }
  const plus = button(page, '放大：看一天');
  await plus.focus();
  await page.keyboard.press('Enter');
  await expect(button(page, '周')).toHaveAttribute('aria-pressed', 'true');
  await expect(plus).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(page, '日')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cal-head h2')).toBeFocused();
  await button(page, '月').click();
  const minus = button(page, '缩小：看更多天');
  await expect(minus).toBeDisabled();
  await page.locator('.cal-month .today-day[aria-current="date"]').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, '日')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cal-head h2')).toBeFocused();
};

const checkFailedPhotoInMonth = async (page: Page, title: string, dayLabel: string) => {
  const card = page.getByRole('article').filter({ hasText: title });
  await card.getByRole('button', { name: `记一记：${title}` }).click();
  await page.route('**/photos', async (route) => {
    await new Promise((r) => setTimeout(r, 250));
    await route.abort();
  }, { times: 1 });
  await card.locator('input[type=file]').last().setInputFiles(sheet('sheet-1.png'));
  await button(page, '月').click();
  await expect(page.getByText(`「${title}」${dayLabel}的照片还没保存。`)).toBeVisible();
  await button(page, '日').click();
  await expect(card).toContainText('照片没保存。');
};

const checkRepeatingTaskMonthTotal = async (
  page: Page, from: string, to: string, title: string, startDay: string,
) => {
  const beforeText = await rangeSummary(page, from, to);
  await button(page, '月').click();
  await expect(page.getByText(beforeText)).toBeVisible();
  await button(page, '日').click();
  await button(page, '家长：添加和修改').click();
  await button(page, '＋ 添加任务').click();
  await page.getByPlaceholder('例如：口算练习 1 页').fill(title);
  await button(page, '每天').click();
  await page.getByLabel('从哪天起').fill(startDay);
  await button(page, '保存').click();
  await expect(page.getByText('已保存。')).toBeVisible();
  const afterText = await rangeSummary(page, from, to);
  expect(afterText).not.toBe(beforeText);
  await button(page, '月').click();
  await expect(page.getByText(afterText)).toBeVisible();
  await button(page, '日').click();
};

export const runFormAndPlus1280 = async (page: Page, info: TestInfo) => {
  await step(page, info, 1, 'form-over-zoom-1280', () => checkFormOverZoom(page, 'J27 表单保留', false));
  await step(page, info, 2, 'plus-zoom-focus-1280', () => checkPlusZoomAndFocus(page, false));
};

export const runPhotoAndRepeat1280 = async (page: Page, info: TestInfo) => {
  await addTask(page, 'J27 拍照任务', '2027-11-16');
  await page.clock.setFixedTime(new Date('2027-11-16T10:00:00+08:00'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/today');
  await step(page, info, 1, 'failed-photo-in-month-1280', () => checkFailedPhotoInMonth(page, 'J27 拍照任务', '11月16日'));
  await step(page, info, 2, 'repeating-month-total-1280', () =>
    checkRepeatingTaskMonthTotal(page, '2027-11-01', '2027-11-16', 'J27 每天读', '2027-11-01'));
};

const checkFormKeptAcrossMonths = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2028-01-12T10:00:00+08:00'));
  await page.goto('/today');
  await button(page, '家长：添加和修改').click();
  await button(page, '＋ 添加任务').click();
  await page.getByPlaceholder('例如：口算练习 1 页').fill('J27 跨月保留');
  await button(page, '月').click();
  await noSideScroll(page);
  await button(page, '后一月 ›').click();
  await expect(page.getByText('「J27 跨月保留」没有保存好。')).toBeVisible();
  await button(page, '打开').click();
  await expect(page.getByRole('heading', { name: '1月12日 星期三' })).toBeVisible();
  await expect(page.getByPlaceholder('例如：口算练习 1 页')).toHaveValue('J27 跨月保留');
  await button(page, '取消').click();
  await button(page, '不要了').click();
  await button(page, '改好了').click();
};

export const runRepairs390 = async (page: Page, info: TestInfo) => {
  await addTask(page, 'J27 手机拍照', '2027-12-14');
  await page.clock.setFixedTime(new Date('2027-12-14T10:00:00+08:00'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/today');
  await step(page, info, 1, 'form-over-zoom-390', () => checkFormOverZoom(page, 'J27 手机表单', true));
  await step(page, info, 2, 'failed-photo-in-month-390', () => checkFailedPhotoInMonth(page, 'J27 手机拍照', '12月14日'));
  await step(page, info, 3, 'repeating-month-total-390', () =>
    checkRepeatingTaskMonthTotal(page, '2027-12-01', '2027-12-14', 'J27 手机每天', '2027-12-01'));
  await step(page, info, 4, 'plus-zoom-focus-390', () => checkPlusZoomAndFocus(page, true));
  await step(page, info, 5, 'form-kept-across-months-390', () => checkFormKeptAcrossMonths(page));
};
