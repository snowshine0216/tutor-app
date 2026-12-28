import { expect, type Page } from '@playwright/test';

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const diaryBox = (page: Page) => page.getByRole('textbox', { name: '日记' });
export const diarySection = (page: Page) => page.getByRole('region', { name: '日记' });
export const voiceEditBox = (page: Page) => page.getByRole('textbox', { name: '可以自己再改' });

export const noHorizontalScroll = async (page: Page, width: number) => {
  if (width <= 390) {
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
  }
};

export const checkWavPayload = (rawBody: string | null) => {
  expect(rawBody).toBeTruthy();
  const parsed = JSON.parse(rawBody!) as { audio: string };
  const buf = Buffer.from(parsed.audio, 'base64');
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
  expect(buf.readUInt16LE(20)).toBe(1);
  expect(buf.readUInt16LE(22)).toBe(1);
  expect(buf.readUInt32LE(24)).toBe(16_000);
  expect(buf.readUInt16LE(34)).toBe(16);
  const dataSize = buf.readUInt32LE(40);
  expect(dataSize).toBe(buf.length - 44);
  expect(dataSize).toBeGreaterThanOrEqual(Math.round(0.3 * 32_000));
  expect(dataSize).toBeLessThanOrEqual(121 * 32_000);
};

export const addTask = async (page: Page, title: string, startDay: string) => {
  const res = await page.request.post('/api/tasks', {
    data: { title, repeat: 'none', startDay, subject: 'chinese' },
  });
  expect(res.ok()).toBe(true);
  return (await res.json() as { id: string }).id;
};

export const shortLabel = (day: string) => {
  const [, month, date] = day.split('-').map(Number);
  return `${month}月${date}日`;
};
