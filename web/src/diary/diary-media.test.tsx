import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiaryMediaItem, DiaryMediaLimits } from '@tutor/shared';
import { DiaryMedia, DiaryMediaView } from './DiaryMedia';
import { DiaryMediaViewer } from './DiaryMediaViewer';
import { DiaryMediaSection, validateMediaLimit } from '../settings/DiaryMediaSection';
import * as mediaApi from './media-api';
import * as mediaPrepare from './media-prepare';
import { useDiaryMedia } from './useDiaryMedia';
import { createDeferred, flushMicrotasks, resetHookRuntime, runInHookRuntime } from './diary-media.test-helper';

const h = vi.hoisted(() => ({ rt: null as unknown as ReturnType<typeof import('./diary-media.test-helper').createHookRuntime> }));
vi.mock('react', async (original) => {
  const real = await original<typeof import('react')>();
  const helper = await import('./diary-media.test-helper');
  h.rt = helper.createHookRuntime();
  return {
    ...real,
    useState: <T,>(init: T | (() => T)) => (h.rt.active ? helper.hookState(h.rt, init) : real.useState(init)),
    useRef: <T,>(init: T) => (h.rt.active ? helper.hookRef(h.rt, init) : real.useRef(init)),
    useCallback: <T extends (...args: never[]) => unknown>(fn: T, deps: unknown[]) => (h.rt.active ? fn : real.useCallback(fn, deps)),
    useEffect: (fn: () => void | (() => void), deps: unknown[]) => (h.rt.active ? helper.hookEffect(h.rt, fn, deps) : real.useEffect(fn, deps)),
  };
});
vi.mock('../tutor', () => ({ useDiaryMediaOn: () => true }));

const limits: DiaryMediaLimits = { photos: 10, videos: 5, maxVideoSec: 120, maxVideoBytes: 150 * 1024 * 1024 };
const items: DiaryMediaItem[] = [
  { id: 'p1', day: '2026-12-30', kind: 'photo', mime: 'image/jpeg', bytes: 1024, durationSec: null, created: 1, thumbUrl: 'https://r2.test/p1-thumb.jpg', url: 'https://r2.test/p1.jpg' },
  { id: 'v1', day: '2026-12-30', kind: 'video', mime: 'video/mp4', bytes: 4096, durationSec: 85, created: 2, thumbUrl: 'https://r2.test/v1-thumb.jpg', url: 'https://r2.test/v1.mp4' },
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
    const photoHtml = renderToStaticMarkup(<DiaryMediaViewer item={items[0]} onClose={noop} onDelete={noop} />);
    expect(photoHtml).toContain('https://r2.test/p1.jpg');
    expect(photoHtml).not.toContain('<video');
    const videoHtml = renderToStaticMarkup(<DiaryMediaViewer item={items[1]} onClose={noop} onDelete={noop} />);
    expect(videoHtml).toContain('<video');
    expect(videoHtml).toContain('preload="metadata"');
    expect(videoHtml).toContain('poster="https://r2.test/v1-thumb.jpg"');
    expect(videoHtml).toContain('src="https://r2.test/v1.mp4"');
  });
});

const stubQueuedUpload = () => {
  const [d1, d2] = [createDeferred<void>(), createDeferred<void>()];
  let n = 0;
  vi.spyOn(mediaApi, 'fetchDayMedia').mockResolvedValue({ enabled: true, limits, items: [] });
  vi.spyOn(mediaPrepare, 'preparePhoto').mockImplementation(async (f) => ({ kind: 'photo', mime: 'image/jpeg', blob: f, thumbBlob: null }));
  const presign = vi.spyOn(mediaApi, 'presignMedia').mockImplementation(async () => ({ id: `id-${++n}`, uploadUrl: 'https://r2.test/u', uploadHeaders: {}, expiresInSec: 600 }));
  vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockImplementation(() => (n === 1 ? d1.promise : d2.promise));
  const commit = vi.spyOn(mediaApi, 'commitMedia').mockImplementation(async (_d, id) => ({ item: { ...items[0], id } }));
  return { d1, d2, presign, commit };
};

describe('diary media cancel, selection, and load-error recovery', () => {
  afterEach(() => { resetHookRuntime(h.rt); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('rejects uploadToPresignedUrl immediately when signal is already aborted', async () => {
    const xhrSpy = vi.fn();
    vi.stubGlobal('XMLHttpRequest', xhrSpy);
    const ac = new AbortController();
    ac.abort();
    await expect(mediaApi.uploadToPresignedUrl('https://r2.test/x', {}, new Blob(['a']), { signal: ac.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(xhrSpy).not.toHaveBeenCalled();
  });

  it('cancelling a queued upload prevents prepare, presign, PUT, and commit for that file', async () => {
    const { d1, d2, presign, commit } = stubQueuedUpload();
    const render = () => runInHookRuntime(h.rt, () => useDiaryMedia('2026-12-30', true));
    render(); await flushMicrotasks();
    const files = ['a.jpg', 'b.jpg', 'c.jpg'].map((name) => new File(['1'], name, { type: 'image/jpeg' }));
    const done = render().addFiles('photo', files); await flushMicrotasks();
    expect(render().uploads).toHaveLength(3);
    render().cancelUpload(render().uploads[2].id);
    expect(render().uploads).toHaveLength(2);
    d1.resolve(); d2.resolve(); await done; await flushMicrotasks();
    expect(presign).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it('clears pending delete confirmation when selection changes', async () => {
    vi.spyOn(mediaApi, 'fetchDayMedia').mockResolvedValue({ enabled: true, limits, items });
    const render = () => runInHookRuntime(h.rt, () => DiaryMedia({ day: '2026-12-30' }));
    render(); await flushMicrotasks();
    type Inner = React.ReactElement<{ sel: { toggleMode: () => void; toggleItem: (id: string) => void; toggleAll: () => void; setConfirmIds: (ids: string[] | null) => void; confirmIds: string[] | null } }>;
    const sel = () => (render() as Inner).props.sel;
    sel().toggleMode(); sel().toggleAll(); sel().setConfirmIds(['p1', 'v1']);
    expect(sel().confirmIds).toEqual(['p1', 'v1']);
    sel().toggleItem('p1');
    expect(sel().confirmIds).toBeNull();
    sel().setConfirmIds(['v1']); sel().toggleAll();
    expect(sel().confirmIds).toBeNull();
  });

  it('shows load error with retry button when fetching day media fails', async () => {
    const fetchSpy = vi.spyOn(mediaApi, 'fetchDayMedia')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ enabled: true, limits, items });
    const render = () => runInHookRuntime(h.rt, () => DiaryMedia({ day: '2026-12-30' }));
    render(); await flushMicrotasks();
    const errEl = render() as React.ReactElement<{ className: string; children: React.ReactElement<{ role: string; children: [unknown, React.ReactElement<{ onClick: () => void }>] }> }>;
    expect(errEl.props.className).toBe('diary-media');
    expect(errEl.props.children.props.role).toBe('alert');
    expect(renderToStaticMarkup(errEl)).toContain('再试一次');
    errEl.props.children.props.children[1].props.onClick();
    render(); await flushMicrotasks();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect((render() as React.ReactElement<{ media: { items: DiaryMediaItem[] } }>).props.media.items).toHaveLength(2);
  });

  it('refuses whole over-limit batch when server has a pending reservation or lowered cap, and refreshes URLs cleanly', async () => {
    const cap2: DiaryMediaLimits = { ...limits, photos: 2 };
    const fetchSpy = vi.spyOn(mediaApi, 'fetchDayMedia')
      .mockResolvedValueOnce({ enabled: true, limits: cap2, used: { photos: 0, videos: 0 }, items: [] })
      .mockResolvedValueOnce({ enabled: true, limits: cap2, used: { photos: 1, videos: 0 }, items: [] })
      .mockResolvedValueOnce({ enabled: true, limits: cap2, used: { photos: 1, videos: 0 }, items: [{ ...items[0], url: 'https://r2.test/fresh.jpg' }] });
    const presignSpy = vi.spyOn(mediaApi, 'presignMedia');
    const render = () => runInHookRuntime(h.rt, () => useDiaryMedia('2026-12-30', true));
    render(); await flushMicrotasks();
    await render().addFiles('photo', ['a.jpg', 'b.jpg'].map((n) => new File(['1'], n, { type: 'image/jpeg' })));
    expect(presignSpy).not.toHaveBeenCalled();
    expect(render().error).toContain('最多放 2 张照片');
    await render().refresh();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(render().items[0].url).toBe('https://r2.test/fresh.jpg');
  });
});
