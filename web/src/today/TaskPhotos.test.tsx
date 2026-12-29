import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from './TaskCard';
import { day, task } from './fixtures.test-helper';
import { PHOTO_MSG } from './photo-state';
import { TaskPhotos, TaskPhotosList } from './TaskPhotos';
import { UnsavedNotice } from './UnsavedNotice';
import { unsavedItems } from './unsaved';
import { entryFor, begin, edit, failed } from './saving';
import { taskKey } from './writes';

const noop = () => undefined;
const baseActions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const photoActions = { pick: noop, retry: noop, dismiss: noop, remove: noop, check: noop };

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
    <TaskPhotos task={{ ...task, photos: [] }} controls={{ held: { photo: retry, message: PHOTO_MSG.saveFailed, title: task.title }, actions: photoActions }} />,
  );
  expect(html).toContain(PHOTO_MSG.saveFailed);
  expect(html).toContain('再试一次');
  expect(html).toContain('不要了');
  expect(day).toBe('2026-12-28');
});

const renderOpenAndClosed = () => {
  const retry = { base64: 'A', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,A' };
  const photos = photosOf(3);
  const openHtml = renderToStaticMarkup(<TaskPhotos task={{ ...task, photos }} controls={{
    held: { photo: retry, message: PHOTO_MSG.saveFailed, title: task.title },
    checkMessage: '照片没有打开。请再试一次。',
    confirmCheck: { photo: photos[1]!, onConfirm: noop, onCancel: noop }, actions: photoActions,
  }} />);
  const closedHtml = renderToStaticMarkup(<TaskCard task={{ ...task, photos }} actions={baseActions} open={false} photo={{
    held: { photo: retry, message: PHOTO_MSG.saveFailed, title: task.title },
    checkMessage: '检查作业正在看另一张，等一下再来。', actions: photoActions,
  }} />);
  return { openHtml, closedHtml };
};

const renderMissingStates = () => {
  const gone = failed(begin(edit(entryFor(day, task), { note: '留着' })), 409);
  const missingHtml = renderToStaticMarkup(<TaskPhotos task={{ ...task, photos: [] }} entry={gone}
    controls={{ state: { missing: true, error: true, message: PHOTO_MSG.missing }, actions: photoActions }} />);
  const items = unsavedItems({
    day, today: day, entries: {}, weeks: { [day]: { load: 'ready', data: { days: [{ day, tasks: [] }] } } },
    epoch: 0, visible: true, photos: { [taskKey(day, task.id)]: { missing: true, lost: true, error: true, message: PHOTO_MSG.missing, title: task.title } },
  });
  const noticeHtml = renderToStaticMarkup(<UnsavedNotice items={items} handlers={{
    openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
    retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled: false,
  }} />);
  return { missingHtml, noticeHtml };
};

it('shows 检查这张 confirmation and error beside photo retry, closed-card failure, missing notice, and disabled pick for missing task', () => {
  const { openHtml, closedHtml } = renderOpenAndClosed();
  for (const text of [PHOTO_MSG.saveFailed, '再试一次', '照片没有打开。请再试一次。', '检查作业里还有一张没看完，换成这张吗？', '换成这张', '不换']) {
    expect(openHtml).toContain(text);
  }
  expect(closedHtml).toContain(PHOTO_MSG.saveFailed);
  expect(closedHtml).toContain('检查作业正在看另一张，等一下再来。');
  expect(closedHtml).toContain('today-save-failed');
  const { missingHtml, noticeHtml } = renderMissingStates();
  expect(missingHtml).toContain('disabled=""');
  expect(noticeHtml).toContain(`「${task.title}」12月28日的照片还没保存。`);
  expect(noticeHtml).toContain('知道了');
});

it('calls check with the exact tapped photo out of three', { meta: { guards: ['R391.17'] } }, () => {
  const photos = photosOf(3);
  const checked: string[] = [];
  const tree = TaskPhotosList({
    photos, busy: false, disabled: false, onAsk: noop, onCancel: noop, onRemove: noop,
    onCheck: (p) => checked.push(p.name),
  });
  for (const item of tree.props.children) item.props.onCheck();
  expect(checked).toEqual(['p1.jpg', 'p2.jpg', 'p3.jpg']);
});
