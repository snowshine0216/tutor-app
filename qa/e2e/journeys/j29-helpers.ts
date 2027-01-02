// Helpers for J29 diary photos & videos E2E journey (offline fake R2).
import { expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noHorizontalScroll } from './j26-helpers';

const FIXTURES = fileURLToPath(new URL('../../fixtures', import.meta.url));
export const PHOTO_1 = join(FIXTURES, 'images/sheet-1.png');
export const PHOTO_2 = join(FIXTURES, 'images/sheet-2.png');
export const PHOTO_3 = join(FIXTURES, 'images/sheet-3.png');

export const makeSampleVideo = (): { path: string; cleanup: () => void } => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-j29-'));
  const path = join(dir, 'sample-2s.mp4');
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=orange:s=160x120:d=2:r=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path], { stdio: 'ignore' });
  return { path, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};

export const mediaPanel = (page: Page) => page.locator('.diary-media');

export const setPhotoLimit = async (page: Page, value: string) => {
  await page.goto('/parent/settings');
  const input = page.getByLabel('每日最多照片数');
  await input.fill(value);
  await input.blur();
  await expect(page.getByText('已保存，马上生效')).toBeVisible();
};

export const openTodayTab = async (page: Page) => {
  await page.goto('/today');
  await expect(mediaPanel(page)).toBeVisible();
};

export const attachFiles = async (page: Page, acceptPrefix: 'image/' | 'video/', files: string[]) => {
  const input = mediaPanel(page).locator(`input[type="file"][accept^="${acceptPrefix}"]`);
  await input.setInputFiles(files);
};

export const verifyVideoPosterNotBlack = async (page: Page) => {
  const poster = mediaPanel(page).getByRole('button', { name: /日记视频/ }).locator('img');
  await expect(poster).toBeVisible();
  const src = await poster.getAttribute('src');
  expect(src).toBeTruthy();
  const maxChannel = await page.evaluate(`(async () => {
    const blob = await (await fetch(${JSON.stringify(src)})).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let peak = 0;
    for (let i = 0; i < data.length; i += 4) peak = Math.max(peak, data[i], data[i + 1], data[i + 2]);
    return peak;
  })()`);
  expect(maxChannel).toBeGreaterThan(20);
};

export const verifyUploadAndCounter = async (page: Page, counter: string, videoPath: string) => {
  await attachFiles(page, 'image/', [PHOTO_1, PHOTO_2, PHOTO_3]);
  await expect(mediaPanel(page).getByRole('alert')).toContainText('这天最多放 2 张照片，还能再加 2 张');
  await expect(mediaPanel(page)).toContainText('照片 0/2 · 视频 0/5');
  await attachFiles(page, 'image/', [PHOTO_1, PHOTO_2]);
  await attachFiles(page, 'video/', [videoPath]);
  await expect(mediaPanel(page)).toContainText(counter);
  expect(await mediaPanel(page).locator('video').count()).toBe(0);
  await verifyVideoPosterNotBlack(page);
};

export const verifyZeroCapDisablesAdd = async (page: Page) => {
  await setPhotoLimit(page, '0');
  await openTodayTab(page);
  await expect(mediaPanel(page).getByRole('button', { name: '添加照片' })).toBeDisabled();
  await expect(mediaPanel(page)).toContainText('照片上传已在设置中关闭');
  await expect(mediaPanel(page)).toContainText('照片 2/0 · 视频 1/5');
  await setPhotoLimit(page, '10');
  await openTodayTab(page);
  await expect(mediaPanel(page).getByRole('button', { name: '添加照片' })).toBeEnabled();
};

export const verifyViewersAndRange = async (page: Page, saw206: () => boolean) => {
  await mediaPanel(page).getByRole('button', { name: '日记照片' }).first().click();
  const photoDialog = page.getByRole('dialog', { name: '查看照片' });
  await expect(photoDialog.locator('img')).toBeVisible();
  await photoDialog.getByRole('button', { name: '关闭' }).click();
  await mediaPanel(page).getByRole('button', { name: /日记视频/ }).click();
  const videoDialog = page.getByRole('dialog', { name: '播放视频' });
  const video = videoDialog.locator('video');
  await expect(video).toHaveAttribute('preload', 'metadata');
  await expect.poll(saw206, { timeout: 10_000 }).toBe(true);
  await videoDialog.getByRole('button', { name: '关闭' }).click();
};

export const verifySingleAndBulkDelete = async (page: Page) => {
  await mediaPanel(page).getByRole('button', { name: '日记照片' }).first().click();
  const dialog = page.getByRole('dialog', { name: '查看照片' });
  await dialog.getByRole('button', { name: '删除' }).click();
  await dialog.getByRole('button', { name: '删掉' }).click();
  await expect(mediaPanel(page)).toContainText('照片 1/10 · 视频 1/5');
  await mediaPanel(page).getByRole('button', { name: '选择' }).click();
  await mediaPanel(page).getByRole('button', { name: '全选' }).click();
  await expect(mediaPanel(page)).toContainText('已选 2 项');
  await mediaPanel(page).getByRole('button', { name: '取消全选' }).click();
  await expect(mediaPanel(page)).toContainText('已选 0 项');
  await mediaPanel(page).getByRole('button', { name: '全选' }).click();
  await mediaPanel(page).getByRole('button', { name: '删除所选 (2)' }).click();
  await mediaPanel(page).getByRole('button', { name: '删掉' }).click();
  await expect(mediaPanel(page)).toContainText('照片 0/10 · 视频 0/5');
};

export const checkMobileReload = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(mediaPanel(page)).toContainText('照片 0/10 · 视频 0/5');
  await noHorizontalScroll(page, 390);
};
