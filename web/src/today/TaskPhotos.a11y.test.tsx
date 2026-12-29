import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { task } from './fixtures.test-helper';
import { PHOTO_MSG } from './photo-state';
import { TaskPhotos, TaskPhotosList } from './TaskPhotos';

const noop = () => undefined;
const photoActions = { pick: noop, retry: noop, dismiss: noop, remove: noop, check: noop };
const photosOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ name: `p${i + 1}.jpg`, url: `/api/photos/p${i + 1}.jpg` }));

it('gives photo buttons distinct accessible names containing the visible text', { meta: { guards: ['R391.34'] } }, () => {
  const html = renderToStaticMarkup(<TaskPhotos task={{ ...task, photos: photosOf(3) }} controls={{ actions: photoActions }} />);
  for (const n of [1, 2, 3]) {
    expect(html).toContain(`aria-label="检查这张，第 ${n} 张"`);
    expect(html).toContain(`aria-label="删除第 ${n} 张"`);
  }
  const confirmHtml = renderToStaticMarkup(
    <TaskPhotosList photos={photosOf(2)} busy={false} disabled={false} confirming="p2.jpg"
      onAsk={noop} onCancel={noop} onRemove={noop} onCheck={noop} />,
  );
  expect(confirmHtml).toContain('aria-label="删掉第 2 张"');
  expect(confirmHtml).toContain('aria-label="不删了，第 2 张"');
});

it('removes the exact chosen photo out of three', { meta: { guards: ['R391.35'] } }, () => {
  const photos = photosOf(3);
  const removed: string[] = [];
  const tree = TaskPhotosList({
    photos, busy: false, disabled: false, onAsk: noop, onCancel: noop,
    onRemove: (name) => removed.push(name), onCheck: noop,
  });
  for (const item of tree.props.children) item.props.onRemove();
  expect(removed).toEqual(['p1.jpg', 'p2.jpg', 'p3.jpg']);
});

it('disables photo picking when only the photo state says the task is missing', { meta: { guards: ['R391.36'] } }, () => {
  const html = renderToStaticMarkup(
    <TaskPhotos task={{ ...task, photos: photosOf(1) }}
      controls={{ state: { missing: true, error: true, message: PHOTO_MSG.missing }, actions: photoActions }} />,
  );
  expect(html.match(/<input[^>]*type="file"[^>]*disabled=""/g)?.length).toBe(2);
  expect(html).toMatch(/aria-label="删除第 1 张"[^>]*disabled=""|disabled=""[^>]*aria-label="删除第 1 张"/);
});
