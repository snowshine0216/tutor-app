import { expect, type Page } from '@playwright/test';
import { addTask, button, diaryBox, diarySection, noHorizontalScroll, voiceEditBox } from './j26-helpers';

export const stubFontsAndClock = async (page: Page, day: string) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.goto('/today');
};

const holdDiaryPut = async (page: Page, day: string) => {
  let releasePut: (() => void) | undefined;
  const gate = new Promise<void>((res) => { releasePut = res; });
  await page.route(`**/api/diary/${day}`, async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    const res = await route.fetch();
    await gate;
    return route.fulfill({ response: res });
  }, { times: 1 });
  return () => releasePut?.();
};

export const runOverlapMerge = async (pageA: Page, pageB: Page, day: string, width: number) => {
  await pageA.setViewportSize({ width: 1280, height: 800 });
  await pageB.setViewportSize({ width, height: 844 });
  await Promise.all([stubFontsAndClock(pageA, day), stubFontsAndClock(pageB, day)]);
  await diaryBox(pageA).fill('今天我和妈妈去公园玩了。');
  await diaryBox(pageA).blur();
  await expect(diarySection(pageA).getByRole('status').first()).toHaveText('已保存');
  const release = await holdDiaryPut(pageB, day);
  await diaryBox(pageB).click();
  await pageB.keyboard.insertText('我');
  await pageB.waitForTimeout(750);
  await pageB.keyboard.insertText('画了一只猫。');
  release();
  await expect(diarySection(pageB)).toContainText('另一台设备也写了这天的日记，两段都放在这里了。');
  await expect(diaryBox(pageB)).toHaveValue(/今天我和妈妈去公园玩了。/);
  await expect(diaryBox(pageB)).toHaveValue(/我画了一只猫。/);
  expect(await diaryBox(pageB).inputValue()).not.toContain('今天和妈妈');
  await noHorizontalScroll(pageB, width);
};

export const runImeDiary = async (page: Page, day: string, width: number) => {
  await page.setViewportSize({ width, height: 844 });
  await stubFontsAndClock(page, day);
  await diaryBox(page).click();
  const cdp = await page.context().newCDPSession(page);
  for (const word of ['今天', '我和', '妈妈', '去公园']) {
    await cdp.send('Input.imeSetComposition', { text: 'pin', selectionStart: 3, selectionEnd: 3 });
    await page.waitForTimeout(120);
    await cdp.send('Input.insertText', { text: word });
    await page.waitForTimeout(120);
  }
  await cdp.send('Input.imeSetComposition', { text: 'ta', selectionStart: 2, selectionEnd: 2 });
  await page.waitForTimeout(800);
  await expect(diarySection(page).getByRole('status').first()).not.toHaveText('正在保存…');
  await expect(diaryBox(page)).toHaveValue('今天我和妈妈去公园ta');
  await page.reload();
  await expect(diaryBox(page)).toHaveValue('今天我和妈妈去公园');
  await noHorizontalScroll(page, width);
};

const recordSimpleDiary = async (page: Page, day: string, width: number, replyText: string) => {
  await page.setViewportSize({ width, height: 844 });
  await stubFontsAndClock(page, day);
  await button(page, '🎤 说日记').click();
  await expect(diarySection(page)).toContainText('正在听……慢慢说');
  await page.waitForTimeout(600);
  await button(page, '说完了').click();
  await expect(voiceEditBox(page)).toHaveValue(replyText);
};

export const runVoiceSwitchGuard = async (page: Page, day: string, width: number) => {
  await addTask(page, 'J26 切换保护任务', day);
  await page.route('**/api/dictation', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ heard: '日记里的话', text: '日记里的话', corrected: false }),
  }));
  await recordSimpleDiary(page, day, width, '日记里的话');
  const card = page.getByRole('article').filter({ hasText: 'J26 切换保护任务' });
  await card.getByRole('button', { name: '记一记' }).click();
  await card.getByRole('button', { name: '🎤 用说的' }).click();
  await expect(card).toContainText('上一段话还没放好，先放好还是不要了？');
  await card.getByRole('button', { name: '去放好' }).click();
  await expect(voiceEditBox(page)).toHaveValue('日记里的话');
  await noHorizontalScroll(page, width);
};

export const runDoubleTapInsert = async (page: Page, day: string, width: number) => {
  let posts = 0;
  await page.route('**/api/dictation', (route) => {
    posts += 1;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ heard: '双击测试', text: '双击测试', corrected: false }) });
  });
  await recordSimpleDiary(page, day, width, '双击测试');
  const target = button(page, '放进日记');
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(diarySection(page)).toContainText('已放进日记');
  await expect(diaryBox(page)).toHaveValue('双击测试');
  await expect(diarySection(page)).not.toContainText('正在打开麦克风');
  await expect(diarySection(page)).not.toContainText('正在听');
  expect(posts).toBe(1);
  await noHorizontalScroll(page, width);
};
