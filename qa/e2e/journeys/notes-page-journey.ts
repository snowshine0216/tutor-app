// J11 with a printed page that has study notes and no questions (T143).
import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';

const NOTES_PHOTO = fileURLToPath(new URL('../../fixtures/images/notes-page.png', import.meta.url));
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pick = (page: Page) => page.locator('input[type=file]:not([capture])').setInputFiles(NOTES_PHOTO);
const sees = (page: Page, text: string) => expect(page.getByText(text, { exact: false })).toBeVisible();

const noQuestionParts = async (page: Page) => {
  for (const part of ['.question-card', '.follow-up', '.study-later']) await expect(page.locator(part)).toHaveCount(0);
  await expect(button(page, '下一题')).toHaveCount(0);
  await expect(page.getByText('0 / 0')).toHaveCount(0);
};

const firstNote = async (page: Page) => {
  await page.goto('/read');
  await pick(page);
  for (const text of ['先学知识点', '1 / 3', 'Key Points 1: Asking about weather']) await sees(page, text);
  for (const name of ['读原文', '听讲解']) await expect(button(page, name)).toBeVisible();
  await noQuestionParts(page);
};

const throughNotes = async (page: Page) => {
  await button(page, '下一个知识点').click();
  for (const text of ['2 / 3', 'Key Points 2: Polite classroom requests']) await sees(page, text);
  await button(page, '上一步').click();
  await sees(page, '1 / 3');
  await button(page, '下一个知识点').click();
  await button(page, '下一个知识点').click();
  for (const text of ['3 / 3', '这一页只有知识点，没有题目。拍下一页看看题目吧！']) await sees(page, text);
  await expect(button(page, '下一个知识点')).toHaveCount(0);
};

export const notesOnlyReading = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'notes-only-first', () => firstNote(page));
  await step(page, info, 2, 'notes-only-nav', () => throughNotes(page));
  expect(errors).toEqual([]);
};
