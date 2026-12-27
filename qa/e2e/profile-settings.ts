import { expect, type Page, type TestInfo } from '@playwright/test';
import type { GradeOption, LearnerProfile } from '@tutor/shared';
import { consoleErrors, step } from './journeys/steps';

const SETTINGS = '**/api/settings';
const TEST_PACKS: GradeOption[] = [
  { id: 'g1', label: { zh: '测试甲', en: 'Test A' }, usualAge: 7 },
  { id: 'g2', label: { zh: '测试乙', en: 'Test B' }, usualAge: 8 },
  { id: 'g3', label: { zh: '测试丙', en: 'Test C' }, usualAge: 9 },
];

export const settingsPut = (page: Page) => page.waitForRequest((r) =>
  r.url().endsWith('/api/settings') && r.method() === 'PUT');

export const statusLine = (page: Page) => page.locator('.settings > p[aria-live="polite"]');

export const openWithTestPacks = async (page: Page, holdAge?: Promise<void>, rejectAge = false) => {
  const response = await page.request.get('/api/settings');
  const initial = await response.json();
  const state = { settings: initial.settings };
  await page.route(SETTINGS, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { ...initial, settings: state.settings, grades: TEST_PACKS } });
      return;
    }
    const patch = route.request().postDataJSON() as Partial<LearnerProfile>;
    if (rejectAge && patch.age === 9) return route.fulfill({ status: 409, json: {} });
    state.settings = { ...state.settings, ...patch };
    const settings = state.settings;
    if (patch.age === 9) await holdAge;
    await route.fulfill({ json: { settings } });
  });
  await page.goto('/parent/settings');
  await expect(page.getByLabel('年级')).toHaveValue('g1');
};

export const failProfileSaves = (page: Page) => page.route(SETTINGS, (route) =>
  route.request().method() === 'PUT' ? route.fulfill({ status: 409, json: {} }) : route.continue());

export const blurInput = async (page: Page, label: string, value: string) => {
  const field = page.getByLabel(label);
  await field.fill(value);
  await field.blur();
};

export const expectInline = async (page: Page, label: string, message: string) => {
  const field = page.getByLabel(label);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator(`#${(await field.getAttribute('aria-describedby'))?.split(' ')[0]}`)).toHaveText(message);
};

export const assertInvalidAgeStaysInline = async (page: Page) => {
  const puts: unknown[] = [];
  const onReq = (r: { method: () => string; url: () => string }) => { if (r.method() === 'PUT' && r.url().endsWith('/api/settings')) puts.push(r); };
  page.on('request', onReq);
  const age = page.getByLabel('年龄');
  await age.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await age.fill('70');
  await age.blur();
  await expect(age).toHaveValue('70');
  await expect(age).toHaveAttribute('aria-invalid', 'true');
  const err = page.locator(`#${await age.getAttribute('aria-describedby')}`);
  await expect(err).toHaveText('请输入 5 到 12 的整数');
  await expect(err).toBeInViewport();
  const [a, e] = [await age.boundingBox(), await err.boundingBox()];
  expect(a && e && Math.abs(e.y - (a.y + a.height)) < 24).toBe(true);
  expect(puts).toHaveLength(0);
  page.off('request', onReq);
};

const PROFILE_HINT = '会随问题发给 AI 模型，请不要写全名、学校或地址。例如：看图比看字快，害怕计时。';

export const saveField = async (page: Page, label: string, value: string, expected: Record<string, unknown>) => {
  const saving = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
  const field = page.getByLabel(label);
  await field.fill(value);
  await field.blur();
  expect((await saving).request().postDataJSON()).toEqual(expected);
  await expect(page.getByText('已保存，马上生效')).toBeVisible();
};

const assertProfileBefore = async (page: Page) => {
  await page.goto('/parent/settings');
  await expect(page.getByLabel('年级')).toHaveValue('g1');
  await expect(page.getByLabel('年级').locator('option')).toHaveCount(1);
  await expect(page.getByLabel('年龄')).toHaveValue('7');
  await expect(page.getByLabel('教材')).toHaveValue('人教版');
  await expect(page.getByText(PROFILE_HINT)).toBeVisible();
};

const assertProfileSaved = async (page: Page, width: number) => {
  if (width === 390) await assertInvalidAgeStaysInline(page);
  await saveField(page, '年龄', '8', { age: 8 });
  if (width === 390) await expect(page.getByLabel('年龄')).toHaveAttribute('aria-invalid', 'false');
  await saveField(page, '教材', '北师大版', { textbook: '北师大版' });
  await saveField(page, '老师要知道的事', '看图比看字快，害怕计时。', { learnerNote: '看图比看字快，害怕计时。' });
  expect(await page.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')).toBe(false);
};

const assertProfileReloaded = async (page: Page) => {
  await page.reload();
  await expect(page.getByLabel('年龄')).toHaveValue('8');
  await expect(page.getByLabel('教材')).toHaveValue('北师大版');
  await expect(page.getByLabel('老师要知道的事')).toHaveValue('看图比看字快，害怕计时。');
};

const checkProfileAt = async (page: Page, width: number, run: () => Promise<void>) => {
  const errors = consoleErrors(page);
  await page.setViewportSize({ width, height: 844 });
  await run();
  expect(errors).toEqual([]);
};

// Each case owns one width. viewportStep would declare both widths for each case in the feature map.
export const checkProfileAt1280 = (page: Page, info: TestInfo) => checkProfileAt(page, 1280, async () => {
  await step(page, info, 1, 'profile-before-1280', () => assertProfileBefore(page));
  await step(page, info, 2, 'profile-saved-1280', () => assertProfileSaved(page, 1280));
  await step(page, info, 3, 'profile-reloaded-1280', () => assertProfileReloaded(page));
});

export const checkProfileAt390 = (page: Page, info: TestInfo) => checkProfileAt(page, 390, async () => {
  await step(page, info, 1, 'profile-before-390', () => assertProfileBefore(page));
  await step(page, info, 2, 'profile-saved-390', () => assertProfileSaved(page, 390));
  await step(page, info, 3, 'profile-reloaded-390', () => assertProfileReloaded(page));
});

const holdProfilePut = async (page: Page, key: keyof LearnerProfile, value: string | number, fail = false) => {
  const gate = Promise.withResolvers<void>();
  await page.route(SETTINGS, async (route) => {
    const req = route.request();
    if (req.method() !== 'PUT' || req.postDataJSON()[key] !== value) return route.fallback();
    await gate.promise;
    return fail ? route.fulfill({ status: 409, json: {} }) : route.fallback();
  });
  return async () => {
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/settings') &&
      r.request().method() === 'PUT' && r.request().postDataJSON()[key] === value);
    gate.resolve();
    await (await reply).finished();
  };
};

export const keepDraftAfterReply = async (page: Page, label: string, key: keyof LearnerProfile, first: string | number, next: string | number) => {
  const release = await holdProfilePut(page, key, first);
  await page.reload();
  const put = settingsPut(page);
  const input = page.getByLabel(label);
  await blurInput(page, label, String(first));
  expect((await put).postDataJSON()).toEqual({ [key]: first });
  await input.fill(String(next));
  await release();
  await expect(statusLine(page)).toHaveText('已保存，马上生效');
  await expect(input).toHaveValue(String(next));
  const newer = settingsPut(page);
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/settings') &&
    r.request().method() === 'PUT' && r.request().postDataJSON()[key] === next);
  await input.blur();
  expect((await newer).postDataJSON()).toEqual({ [key]: next });
  expect((await saved).ok()).toBe(true);
};

export const keepLatestSaveMessage = async (page: Page, label: string, key: 'age' | 'grade', first: string | number, next: string | number) => {
  const release = await holdProfilePut(page, key, first, true);
  const field = page.getByLabel(label);
  const save = (value: string | number) => key === 'grade' ? field.selectOption(String(value)) : blurInput(page, label, String(value));
  const put = settingsPut(page);
  await save(first);
  expect((await put).postDataJSON()).toMatchObject({ [key]: first });
  await save(next);
  await expect(field).toHaveValue(String(next));
  await expect(statusLine(page)).toHaveText('已保存，马上生效');
  await release();
  // Give the page time to handle the response body and render before asserting that the message is unchanged.
  await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
};
