import { expect } from '@playwright/test';
import { button, card, open } from './j24-child';
import type { PhotoRun } from './j25-photos';

const SAVED = "sessionStorage.getItem('tutor.check.result')";

/** A finished result survives a reload, but not a new photo sent from 今天. */
export const newPhotoClearsSavedResult = async ({ page, title }: PhotoRun) => {
  await page.reload();
  await expect(button(page, '再检查一张')).toBeVisible();
  await page.goto('/today');
  await open(page, title);
  await card(page, title).getByRole('button', { name: '检查这张，第 1 张', exact: true }).click();
  await expect(page.locator('.drop img')).toBeVisible();
  await expect.poll(() => page.evaluate(SAVED)).toBeNull();
  await page.reload();
  await expect(button(page, '开始检查')).toBeVisible();
  await expect(button(page, '再检查一张')).toHaveCount(0);
};
