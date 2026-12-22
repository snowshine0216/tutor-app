// J11 steps 6 and 7: the saved word in the parent notebook, then a practice sheet made from it.
import { expect, type Page } from '@playwright/test';

const wordCard = (page: Page) => page.getByRole('article').filter({ has: page.getByText('each', { exact: true }) });

export const reviewSavedWord = async (page: Page) => {
  await page.getByRole('tab', { name: '家长' }).click();
  await page.getByRole('tab', { name: '知识库' }).click();
  const card = wordCard(page);
  await expect(card).toContainText('还不认识');
  await card.getByRole('button', { name: '已学会' }).click();
  await expect(page.getByRole('status')).toContainText('已保存');
  await page.reload();
  await expect(card).toContainText('已学会');
};

export const practiceFromSavedWord = async (page: Page) => {
  const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
  await wordCard(page).getByRole('button', { name: '生成练习单' }).click();
  expect((await making).postDataJSON()).toMatchObject({ subject: 'english', skill: 'each', focus: 'each' });
  await expect(page.locator('.print-sheet .qcard')).toHaveCount(6);
  await expect(page.locator('.print-sheet')).toContainText('Each child');
};
