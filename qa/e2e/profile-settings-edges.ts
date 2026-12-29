import { expect, type Page, type TestInfo } from '@playwright/test';
import { blurInput, expectInline, failProfileSaves, openWithTestPacks, settingsPut, statusLine } from './profile-settings';
import { step } from './journeys/steps';

const SETTINGS = '**/api/settings';

const releasePut = async (page: Page, gate: PromiseWithResolvers<void>, match: (patch: Record<string, unknown>) => boolean) => {
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/settings') &&
    r.request().method() === 'PUT' && match(r.request().postDataJSON() as Record<string, unknown>));
  gate.resolve();
  await (await reply).finished();
};

const holdPutMatching = async (page: Page, match: (patch: Record<string, unknown>) => boolean) => {
  const gate = Promise.withResolvers<void>();
  const fetched = Promise.withResolvers<void>();
  await page.route(SETTINGS, async (route) => {
    const req = route.request();
    if (req.method() !== 'PUT' || !match(req.postDataJSON() as Record<string, unknown>)) return route.fallback();
    const response = await route.fetch();
    fetched.resolve();
    await gate.promise;
    return route.fulfill({ response });
  });
  return { fetched: fetched.promise, release: () => releasePut(page, gate, match) };
};

const flush = (page: Page) =>
  page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');

const checkVideoThenAge = async (page: Page) => {
  const video = await holdPutMatching(page, (p) => p.videoDemos === true);
  const demo = page.getByRole('checkbox', { name: /生成 5 秒小演示/ });
  await demo.click();
  await video.fetched;
  const agePut = page.waitForResponse((r) => r.url().endsWith('/api/settings') &&
    r.request().method() === 'PUT' && r.request().postData() === '{"age":9}');
  await blurInput(page, '年龄', '9');
  await agePut;
  await expect(page.getByLabel('年龄')).toHaveValue('9');
  await video.release();
  await flush(page);
  await expect(page.getByLabel('年龄')).toHaveValue('9');
  await expect(demo).toBeChecked();
};

const checkAgeThenVideo = async (page: Page) => {
  const age = await holdPutMatching(page, (p) => p.age === 10);
  await blurInput(page, '年龄', '10');
  await age.fetched;
  const demo = page.getByRole('checkbox', { name: /生成 5 秒小演示/ });
  const videoPut = page.waitForResponse((r) => r.url().endsWith('/api/settings') &&
    r.request().method() === 'PUT' && r.request().postData() === '{"videoDemos":false}');
  await demo.click();
  await videoPut;
  await expect(demo).not.toBeChecked();
  await age.release();
  await flush(page);
  await expect(demo).not.toBeChecked();
  await expect(page.getByLabel('年龄')).toHaveValue('10');
};

export const checkSettingsOutOfOrder = async (page: Page, info: TestInfo) => {
  await page.request.put('/api/settings', { data: { videoDemos: false, age: 7 } });
  await page.goto('/parent/settings');
  await expect(page.getByLabel('年龄')).toHaveValue('7');
  await step(page, info, 1, 'settings-out-of-order', async () => {
    await checkVideoThenAge(page);
    await page.unroute(SETTINGS);
    await checkAgeThenVideo(page);
  });
  return { age: await page.getByLabel('年龄').inputValue(), demo: await page.getByRole('checkbox', { name: /生成 5 秒小演示/ }).isChecked() };
};

export const checkRefusedAgeGradeChange = async (page: Page, info: TestInfo) => {
  await openWithTestPacks(page);
  let patch: unknown;
  await step(page, info, 1, 'refused-age-grade-change', async () => {
    await blurInput(page, '年龄', '70');
    await expectInline(page, '年龄', '请输入 5 到 12 的整数');
    const gradePut = settingsPut(page);
    await page.getByLabel('年级').selectOption('g2');
    patch = (await gradePut).postDataJSON();
    await expect(page.getByLabel('年级')).toHaveValue('g2');
    await expect(page.getByLabel('年龄')).toHaveValue('70');
    await expectInline(page, '年龄', '请输入 5 到 12 的整数');
    await expect(statusLine(page)).toHaveText('请输入 5 到 12 的整数');
    await expect(page.getByText('年级已保存，马上生效')).toBeVisible();
  });
  return { patch, age: await page.getByLabel('年龄').inputValue(), invalid: await page.getByLabel('年龄').getAttribute('aria-invalid') };
};

export const checkSelectInvalidBorder = async (page: Page, info: TestInfo) => {
  await openWithTestPacks(page);
  await failProfileSaves(page);
  await step(page, info, 1, 'select-invalid-border', async () => {
    await blurInput(page, '教材', '北师大版');
    await page.getByLabel('年级').selectOption('g2');
    await expectInline(page, '教材', '保存失败');
    await expectInline(page, '年级', '保存失败');
    await expect(page.getByLabel('教材')).toHaveCSS('border-top-color', 'rgb(226, 59, 92)');
  });
  return page.getByLabel('年级');
};
