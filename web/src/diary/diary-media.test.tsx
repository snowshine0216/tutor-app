import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DiaryMediaItem, DiaryMediaLimits } from '@tutor/shared';
import { DiaryMediaView } from './DiaryMedia';
import { DiaryMediaViewer } from './DiaryMediaViewer';
import { DiaryMediaSection } from '../settings/DiaryMediaSection';
import { validateMediaLimit } from '../settings/DiaryMediaSection';

const limits: DiaryMediaLimits = { photos: 10, videos: 5, maxVideoSec: 120, maxVideoBytes: 150 * 1024 * 1024 };
const items: DiaryMediaItem[] = [
  {
    id: 'p1', day: '2026-12-30', kind: 'photo', mime: 'image/jpeg', bytes: 1024,
    durationSec: null, created: 1, thumbUrl: 'https://r2.test/p1-thumb.jpg', url: 'https://r2.test/p1.jpg',
  },
  {
    id: 'v1', day: '2026-12-30', kind: 'video', mime: 'video/mp4', bytes: 4096,
    durationSec: 85, created: 2, thumbUrl: 'https://r2.test/v1-thumb.jpg', url: 'https://r2.test/v1.mp4',
  },
];

const noop = () => undefined;

describe('DiaryMediaSection', () => {
  it('renders parent-adjustable limits and validates integer bounds', () => {
    const html = renderToStaticMarkup(
      <DiaryMediaSection settings={{ diaryMaxPhotos: 10, diaryMaxVideos: 5, diaryMaxVideoMb: 150 }} onSave={noop} onError={noop} />,
    );
    expect(html).toContain('日记照片与视频');
    expect(html).toContain('每日最多照片数');
    expect(html).toContain('每日最多视频数');
    expect(html).toContain('单个视频上限 (MB)');
    expect(validateMediaLimit('0', 0, 50)).toEqual({ ok: true, value: 0 });
    expect(validateMediaLimit('51', 0, 50).ok).toBe(false);
    expect(validateMediaLimit('2.5', 0, 20).ok).toBe(false);
    expect(validateMediaLimit('9', 10, 500).ok).toBe(false);
  });
});

describe('DiaryMediaView and DiaryMediaViewer', () => {
  it('renders lazy thumbnail grid without eager video elements and shows duration badge', () => {
    const html = renderToStaticMarkup(
      <DiaryMediaView
        limits={limits} items={items} uploads={[]} error={null} busy={false}
        selecting={false} selected={new Set()} confirmIds={null}
        onAddFiles={noop} onCancelUpload={noop} onOpen={noop}
        onToggleSelectMode={noop} onToggleItem={noop} onSelectAll={noop}
        onRequestDelete={noop} onConfirmDelete={noop} onCancelDelete={noop}
      />,
    );
    expect(html).toContain('照片 1/10 · 视频 1/5');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('1:25');
    expect(html).toContain('选择');
    expect(html).not.toContain('<video');
  });

  it('shows disabled hint when cap is 0 and batch refusal / selection / confirm banners', () => {
    const html = renderToStaticMarkup(
      <DiaryMediaView
        limits={{ ...limits, photos: 0 }} items={items} uploads={[]}
        error="这天最多放 5 个视频，还能再加 1 个" busy={false}
        selecting={true} selected={new Set(['p1'])} confirmIds={['p1']}
        onAddFiles={noop} onCancelUpload={noop} onOpen={noop}
        onToggleSelectMode={noop} onToggleItem={noop} onSelectAll={noop}
        onRequestDelete={noop} onConfirmDelete={noop} onCancelDelete={noop}
      />,
    );
    expect(html).toContain('照片上传已在设置中关闭');
    expect(html).toContain('这天最多放 5 个视频，还能再加 1 个');
    expect(html).toContain('已选 1 项');
    expect(html).toContain('全选');
    expect(html).toContain('删除所选 (1)');
    expect(html).toContain('确认删掉这 1 项吗？');
  });

  it('renders photo lightbox and video player with metadata preload and poster only when opened', () => {
    const photoHtml = renderToStaticMarkup(
      <DiaryMediaViewer item={items[0]} onClose={noop} onDelete={noop} />,
    );
    expect(photoHtml).toContain('https://r2.test/p1.jpg');
    expect(photoHtml).not.toContain('<video');

    const videoHtml = renderToStaticMarkup(
      <DiaryMediaViewer item={items[1]} onClose={noop} onDelete={noop} />,
    );
    expect(videoHtml).toContain('<video');
    expect(videoHtml).toContain('preload="metadata"');
    expect(videoHtml).toContain('poster="https://r2.test/v1-thumb.jpg"');
    expect(videoHtml).toContain('src="https://r2.test/v1.mp4"');
  });
});
