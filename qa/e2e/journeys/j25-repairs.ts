import { expect, type Request } from '@playwright/test';
import { shortDayLabel } from '../../../web/src/today/days';
import { button, card, open } from './j20-child';
import { choose, field, form, openEdit, parent } from './j20-parent';
import { library, photoUrl, thumb, uploadOne, type PhotoRun } from './j25-photos';
import { sheet } from './steps';

const makeGate = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
};

const holdPhotoFetch = async (run: PhotoRun) => {
  const gate = makeGate();
  let seen!: () => void;
  const requested = new Promise<void>((resolve) => { seen = resolve; });
  const pattern = '**/api/photos/**';
  await run.page.route(pattern, async (route) => { seen(); await gate.promise; await route.continue().catch(() => undefined); });
  return { gate, requested, pattern };
};

const leaveBeforePhotoArrives = async (run: PhotoRun, gate: ReturnType<typeof makeGate>, requested: Promise<void>) => {
  await card(run.page, run.title).getByRole('button', { name: '检查这张，第 1 张', exact: true }).click();
  await requested;
  await run.page.getByRole('tab', { name: '家长', exact: true }).click();
  await expect(run.page).toHaveURL(/\/parent\/dashboard$/);
  gate.release();
  await run.page.waitForTimeout(250);
  await expect(run.page).toHaveURL(/\/parent\/dashboard$/);
  await run.page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await expect(run.page).toHaveURL(/\/check$/);
  await expect(run.page.locator('.drop img')).toHaveCount(0);
};

export const slowCheckAfterLeaving = async (run: PhotoRun) => {
  await run.page.goto('/today');
  await open(run.page, run.title);
  await uploadOne(run, 'sheet-1.png', 1);
  const { gate, requested, pattern } = await holdPhotoFetch(run);
  try { await leaveBeforePhotoArrives(run, gate, requested); }
  finally { gate.release(); await run.page.unroute(pattern); }
};

const editWhileCheckDelayed = async (run: PhotoRun, gate: ReturnType<typeof makeGate>, requested: Promise<void>) => {
  await card(run.page, run.title).getByRole('button', { name: '检查这张，第 1 张', exact: true }).click();
  await requested;
  await parent(run.page); await openEdit(run.page, run.title);
  await field(run.page, '任务').fill('新任务标题');
  gate.release(); await run.page.waitForTimeout(250);
  await expect(run.page).toHaveURL(/\/today$/);
  await expect(field(run.page, '任务')).toHaveValue('新任务标题');
  await choose(run.page, '取消');
  await run.page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await expect(run.page.locator('.drop img')).toHaveCount(0);
};

export const slowCheckKeepsParentForm = async (run: PhotoRun) => {
  await run.page.goto('/today');
  await open(run.page, run.title);
  await uploadOne(run, 'sheet-1.png', 1);
  const { gate, requested, pattern } = await holdPhotoFetch(run);
  try { await editWhileCheckDelayed(run, gate, requested); }
  finally { gate.release(); await run.page.unroute(pattern); }
};

const holdPhotoPost500 = async (run: PhotoRun) => {
  const gate = makeGate();
  let seen!: () => void;
  const requested = new Promise<void>((resolve) => { seen = resolve; });
  await run.page.route(photoUrl(run.id, run.day), async (route) => {
    if (route.request().method() !== 'POST') { await route.fallback(); return; }
    seen(); await gate.promise;
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"error"}' });
  }, { times: 1 });
  return { gate, requested };
};

const tryEditDuringUpload = async (run: PhotoRun, gate: ReturnType<typeof makeGate>, requested: Promise<void>) => {
  await run.page.goto('/today');
  await open(run.page, run.title);
  await library(run.page, run.title).setInputFiles(sheet('sheet-1.png'));
  await requested;
  await expect(card(run.page, run.title).locator('.today-photo-status')).toHaveText('正在保存照片…');
  await parent(run.page);
  await openEdit(run.page, run.title);
  await field(run.page, '任务').fill(`${run.title} 改`);
  await choose(run.page, '保存');
  gate.release();
  await expect(form(run.page).getByRole('status')).toHaveText('先把没保存的内容保存好。');
};

export const parentEditBlockedByUpload = async (run: PhotoRun) => {
  const { gate, requested } = await holdPhotoPost500(run);
  const patches: string[] = [];
  const track = (req: Request) => { if (req.method() === 'PATCH' && req.url().includes(`/api/tasks/${run.id}`)) patches.push(req.url()); };
  run.page.on('request', track);
  try {
    await tryEditDuringUpload(run, gate, requested);
    expect(patches).toEqual([]);
    await choose(run.page, '取消');
    await expect(card(run.page, run.title).locator('.today-photo-status')).toHaveText('照片没保存。');
    await expect(card(run.page, run.title).getByRole('button', { name: '再试一次', exact: true })).toBeVisible();
  } finally { gate.release(); run.page.off('request', track); }
};

export const heldPhotoShownOnOtherDay = async (run: PhotoRun) => {
  await button(run.page, '后一天 ›').click();
  const banner = run.page.locator('.today-unsaved');
  await expect(banner).toContainText(`「${run.title}」${shortDayLabel(run.day)}的照片还没保存。`);
  await expect(banner.getByRole('button', { name: '不要了', exact: true })).toBeVisible();
  const saved = run.page.waitForResponse((r) => r.url().includes(`/api/tasks/${run.id}/days/${run.day}/photos`) && r.request().method() === 'POST' && r.ok());
  await banner.getByRole('button', { name: '再试一次', exact: true }).click();
  await saved;
  await expect(banner).toHaveCount(0);
  await button(run.page, '‹ 前一天').click();
  await run.page.reload();
  await open(run.page, run.title);
  await expect(thumb(run.page, run.title, 1)).toBeVisible();
};

export const failedUploadCoveredByForm = async (run: PhotoRun) => {
  await run.page.goto('/today');
  await open(run.page, run.title);
  await uploadOne(run, 'sheet-1.png', 1);
  const { gate, requested } = await holdPhotoPost500(run);
  try {
    await library(run.page, run.title).setInputFiles(sheet('sheet-2.png'));
    await requested;
    await parent(run.page);
    await openEdit(run.page, run.title);
    gate.release();
    const banner = run.page.locator('.today-unsaved');
    await expect(banner).toContainText(`「${run.title}」${shortDayLabel(run.day)}的照片还没保存。`);
    await expect(banner.getByRole('button', { name: '再试一次', exact: true })).toBeVisible();
    await expect(banner.getByRole('button', { name: '不要了', exact: true })).toBeVisible();
    await choose(run.page, '取消');
  } finally { gate.release(); }
};

const holdDelete500 = async (run: PhotoRun) => {
  const gate = makeGate();
  let seen!: () => void;
  const requested = new Promise<void>((resolve) => { seen = resolve; });
  await run.page.route(`${photoUrl(run.id, run.day)}/*`, async (route) => {
    if (route.request().method() !== 'DELETE') { await route.fallback(); return; }
    seen(); await gate.promise;
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"error"}' });
  }, { times: 1 });
  return { gate, requested };
};

const refuseDeleteAway = async (run: PhotoRun, leave: () => Promise<void>) => {
  const held = await holdDelete500(run);
  try {
    await card(run.page, run.title).getByRole('button', { name: '删除第 1 张', exact: true }).click();
    await card(run.page, run.title).getByRole('button', { name: '删掉第 1 张', exact: true }).click();
    await held.requested;
    await leave();
    held.gate.release();
    const banner = run.page.locator('.today-unsaved');
    await expect(banner).toContainText('没有删掉。请再试一次。');
    await banner.getByRole('button', { name: '知道了', exact: true }).click();
    await expect(banner).toHaveCount(0);
  } finally { held.gate.release(); }
};

export const refusalNoticeOtherDayAndView = async (run: PhotoRun) => {
  await run.page.goto('/today');
  await open(run.page, run.title);
  await uploadOne(run, 'sheet-1.png', 1);
  await refuseDeleteAway(run, () => button(run.page, '后一天 ›').click());
  await button(run.page, '‹ 前一天').click();
  await refuseDeleteAway(run, () => run.page.getByRole('button', { name: '周', exact: true }).click());
};
