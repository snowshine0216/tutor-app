// J3 Practice from the last mistakes (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j3-practice.md):
// check a sheet with a mistake → 练一练 makes 6 questions from it, easy → hard → she answers (one wrong first, then a
// hint) → score → 打印练习卷 → a 2-page A4 sheet (questions, then the answer key for the parent).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';

import { ANSWERS, printProblems } from '../practice-print';

const answer = async (page: Page, value: string) => {
  await page.getByRole('textbox', { name: '在这里写答案' }).fill(value);
  await page.getByRole('button', { name: '检查', exact: true }).click();
};

test('J3 practice from the last mistakes: six questions easy to hard, a hint after a wrong answer, a 2-page A4 print', async ({ page }, info) => {
  const errors = consoleErrors(page);

  await step(page, info, 1, 'checked-sheet', async () => {
    await page.goto('/check');
    await pickPhoto(page, 'sheet-1.png');
    await page.getByRole('button', { name: '开始检查' }).click();
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 4 / 5 题')).toBeVisible();
  });

  await step(page, info, 2, 'practice-made', async () => {
    const making = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
    await page.getByRole('tab', { name: '练一练' }).click();
    expect((await making).postDataJSON()).toMatchObject({ subject: 'math', mistakes: [expect.objectContaining({ question: '7 + 6 =', student: '12' })] });
    await expect(page.getByText('根据刚才作业里的 1 道错题')).toBeVisible();
    await expect(page.locator('.lv')).toContainText('难度 1');
    await expect(page.locator('.lv-dots i')).toHaveCount(6);
  });

  await step(page, info, 3, 'hint-after-wrong', async () => {
    await answer(page, ANSWERS[0]);
    await page.getByRole('button', { name: '下一题' }).click();
    await answer(page, ANSWERS[1]);
    await page.getByRole('button', { name: '下一题' }).click();
    await expect(page.locator('.lv')).toContainText('难度 3');
    await answer(page, '12'); // the same slip as on her homework
    await expect(page.locator('.fb.bad')).toContainText('差一点点！提示：');
    await expect(page.locator('.fb.bad')).toContainText('7 还差几个凑成 10？');
    // Immediately saved to 错题库 (/api/attempts, right=false) on 1st-try miss, never to 知识库 (/api/knowledge).
    await expect.poll(async () => {
      const wrong = await (await page.request.get('/api/attempts?result=wrong&source=practice&size=50')).json();
      return wrong.rows.some((r: { student: string; right: boolean }) => r.student === '12' && !r.right);
    }).toBe(true);
    const kb = await (await page.request.get('/api/knowledge')).json();
    expect(kb.entries.some((e: { topic: string }) => e.topic.includes('7 + 6') || e.topic.includes('7+6'))).toBe(false);
  });

  await step(page, info, 4, 'all-answered', async () => {
    const before = (await (await page.request.get('/api/attempts?result=wrong&source=practice&size=50')).json()).rows.length;
    await answer(page, ANSWERS[2]);
    await expect(page.locator('.fb.ok')).toBeVisible();
    // Try 2 after a 1st-try miss must not create a duplicate wrong row.
    const after = (await (await page.request.get('/api/attempts?result=wrong&source=practice&size=50')).json()).rows.length;
    expect(after).toBe(before);
    for (const [k, value] of ANSWERS.slice(3).entries()) {
      await page.getByRole('button', { name: '下一题' }).click();
      await expect(page.locator('.lv')).toContainText(`难度 ${k + 4}`);
      await answer(page, value);
    }
    await page.getByRole('button', { name: '下一题' }).click();
    await expect(page.getByText('这一组做完啦！')).toBeVisible();
    await expect(page.getByText('答对 5 / 6 题')).toBeVisible(); // first-try score: level 3 took two tries
  });

  await step(page, info, 5, 'print', async () => {
    // window.print opens the OS dialog; count the call instead, then render the print media to PDF ourselves.
    await page.evaluate(() => { const w = globalThis as unknown as { printed: number; print: () => void }; w.printed = 0; w.print = () => { w.printed += 1; }; });
    await page.getByRole('button', { name: '打印练习卷' }).click();
    expect(await page.evaluate(() => (globalThis as unknown as { printed: number }).printed)).toBe(1);
    const sheetEl = page.locator('.print-sheet');
    await expect(sheetEl.locator('.qcard')).toHaveCount(6);
    await expect(sheetEl).toContainText('姓名：测试宝贝');
    await expect(sheetEl.locator('.key li')).toHaveCount(6);
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true });
    const path = info.outputPath('practice-sheet.pdf');
    writeFileSync(path, pdf);
    await info.attach('practice-sheet.pdf', { path, contentType: 'application/pdf' });
    const infoText = execFileSync('pdfinfo', ['-f', '1', '-l', '2', path], { encoding: 'utf8' });
    const text = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' });
    expect(printProblems(infoText, text)).toEqual([]);
  });

  expect(errors).toEqual([]);
});
