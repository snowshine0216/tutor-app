import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from './TaskCard';
import { day, task } from './fixtures.test-helper';
import { PHOTO_MSG } from './photo-state';
import { TaskPhotos } from './TaskPhotos';

const noop = () => undefined;
const baseActions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const photoActions = { pick: noop, retry: noop, remove: noop, check: noop };

const photosOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ name: `p${i + 1}.jpg`, url: `/api/photos/p${i + 1}.jpg` }));

it('renders 做完的练习单 after 备注 with thumbnails, 检查这张, remove, PhotoPick and zoom dialog', () => {
  const html = renderToStaticMarkup(
    <TaskCard task={{ ...task, photos: photosOf(2) }} actions={baseActions} open photo={{ actions: photoActions }} />,
  );
  expect(html.indexOf('备注')).toBeLessThan(html.indexOf('做完的练习单'));
  for (const text of [
    '2 张照片', 'alt="做完的练习单 1"', 'alt="做完的练习单 2"',
    '检查这张', '删除', '拍照', '从相册选', '<dialog', '关闭',
  ]) expect(html).toContain(text);
  expect(html).not.toContain('最多放 6 张。');
});

it('replaces PhotoPick with the limit notice at 6 photos', () => {
  const html = renderToStaticMarkup(
    <TaskPhotos task={{ ...task, photos: photosOf(6) }} controls={{ actions: photoActions }} />,
  );
  expect(html).toContain('最多放 6 张。');
  expect(html).not.toContain('拍照');
  expect(html).not.toContain('从相册选');
});

it('renders failure message and 再试一次 when retry photo is kept', () => {
  const retry = { base64: 'A', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,A' };
  const html = renderToStaticMarkup(
    <TaskPhotos task={{ ...task, photos: [] }} controls={{ state: { message: PHOTO_MSG.saveFailed, error: true, retry }, actions: photoActions }} />,
  );
  expect(html).toContain(PHOTO_MSG.saveFailed);
  expect(html).toContain('再试一次');
  expect(day).toBe('2026-12-28');
});
