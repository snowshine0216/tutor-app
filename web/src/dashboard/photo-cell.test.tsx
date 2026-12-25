import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteAttemptPhoto, putAttemptPhoto, type AttemptRow } from '../api';
import { History } from './History';
import { PhotoCell, PhotoCellView } from './PhotoCell';
import { PhotoZoom } from './PhotoZoom';
import { initialPhotoState, nextPhotoState, PHOTO_FAILED_TEXT, photoCell, photoSrc } from './photo-cell';

vi.mock('../figure/enabled', () => ({ useFiguresEnabled: () => false }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const base = { ts: 1, day: '2026-12-25', source: 'homework', subject: 'math', skill: '图形', student: '2', correct: '3', right: false, err: 'careless' } as const;
const row = (id: string, question: string, photo?: AttemptRow['photo']): AttemptRow => ({ ...base, id, question, ...(photo ? { photo } : {}) });
const withPhoto = row('a1', '不能滚动，只能推动的是？', { url: '/api/photos/abc.jpg' });
const withoutPhoto = row('a2', '8 + 5 =');
const historyHtml = (rows: AttemptRow[]) => renderToStaticMarkup(<MemoryRouter><History rows={rows} refresh={() => undefined} /></MemoryRouter>);

describe('photo-cell model and PhotoCell view', () => {
  it('PAGE: row without photo renders nothing and model returns none', { meta: { guards: ['R320.40'] } }, () => {
    expect(photoCell(withoutPhoto, initialPhotoState)).toEqual({ kind: 'none' });
    expect(renderToStaticMarkup(<PhotoCell row={withoutPhoto} />)).toBe('');
  });

  it('PAGE: row with photo renders lazy thumbnail with question in accessible name and zoom dialog', { meta: { guards: ['R320.41'] } }, () => {
    const html = renderToStaticMarkup(<PhotoCell row={withPhoto} />);
    expect(photoCell(withPhoto, initialPhotoState)).toMatchObject({ kind: 'image', src: '/api/photos/abc.jpg', alt: '作业照片：不能滚动，只能推动的是？', zoomLabel: '放大作业照片：不能滚动，只能推动的是？' });
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('aria-label="放大作业照片：不能滚动，只能推动的是？"');
    expect(html).toContain('src="/api/photos/abc.jpg"');
    expect(html).toContain('<dialog');
    expect(html).toContain('>放大<');
    expect(html).toContain('>关闭<');
  });

  it('PAGE: a closed zoom dialog does not download the full photo: every image in the cell is lazy', { meta: { guards: ['R320.61'] } }, () => {
    const html = renderToStaticMarkup(<PhotoCell row={{ question: '大', photo: { url: '/api/photos/a.jpg' } }} />);
    const images = html.match(/<img[^>]*>/g) ?? [];
    expect(images).toHaveLength(2);
    expect(images.filter((tag) => !tag.includes('loading="lazy"'))).toEqual([]);
  });

  it('PAGE: failed photo state shows 图片暂时打不开 and 重试 with the question in the button name', { meta: { guards: ['R320.42'] } }, () => {
    const failed = nextPhotoState(initialPhotoState, 'error');
    const model = photoCell(withPhoto, failed);
    expect(model).toMatchObject({ kind: 'failed', message: PHOTO_FAILED_TEXT, retrying: false, retryLabel: '重试作业照片：不能滚动，只能推动的是？' });
    const html = renderToStaticMarkup(<PhotoCellView model={model} onError={() => undefined} onLoad={() => undefined} onRetry={() => undefined} />);
    expect(html).toContain('图片暂时打不开');
    expect(html).toContain('重试');
    expect(html).toContain('aria-label="重试作业照片：不能滚动，只能推动的是？"');
    expect(html).not.toContain('<img');
  });

  it('PAGE: retry increments attempt and appends a new query string preserving params and hash', { meta: { guards: ['R320.43'] } }, () => {
    expect(photoSrc('/api/photos/a.jpg', 0)).toBe('/api/photos/a.jpg');
    expect(photoSrc('/api/photos/a.jpg', 1)).toBe('/api/photos/a.jpg?retry=1');
    expect(photoSrc('/api/photos/a.jpg?v=2', 1)).toBe('/api/photos/a.jpg?v=2&retry=1');
    expect(photoSrc('/api/photos/a.jpg?v=2#top', 2)).toBe('/api/photos/a.jpg?v=2&retry=2#top');
    const retrying = nextPhotoState(nextPhotoState(initialPhotoState, 'error'), 'retry');
    expect(retrying).toEqual({ attempt: 1, status: 'retrying' });
  });

  it('PAGE: load after retry replaces the failure state back to the image at the retried url', { meta: { guards: ['R320.44'] } }, () => {
    const retrying = nextPhotoState(nextPhotoState(initialPhotoState, 'error'), 'retry');
    const loaded = nextPhotoState(retrying, 'load');
    expect(loaded).toEqual({ attempt: 1, status: 'ready' });
    expect(photoCell(withPhoto, loaded)).toMatchObject({ kind: 'image', src: '/api/photos/abc.jpg?retry=1' });
  });

  it('PAGE: second failure after retry stays failed and next retry uses a new query string', { meta: { guards: ['R320.45'] } }, () => {
    const firstRetry = nextPhotoState(nextPhotoState(initialPhotoState, 'error'), 'retry');
    const secondFail = nextPhotoState(firstRetry, 'error');
    const secondRetry = nextPhotoState(secondFail, 'retry');
    expect(secondFail).toEqual({ attempt: 1, status: 'failed' });
    expect(secondRetry).toEqual({ attempt: 2, status: 'retrying' });
    expect(photoCell(withPhoto, secondRetry)).toMatchObject({ kind: 'failed', src: '/api/photos/abc.jpg?retry=2', retrying: true });
  });

  it('PAGE: PhotoCell retry probe requests the new URL while keeping the failure message until load', { meta: { guards: ['R320.59'] } }, () => {
    const retrying = nextPhotoState(nextPhotoState(initialPhotoState, 'error'), 'retry');
    const html = renderToStaticMarkup(<PhotoCellView model={photoCell(withPhoto, retrying)} onError={() => undefined} onLoad={() => undefined} onRetry={() => undefined} />);
    expect(html).toContain('图片暂时打不开');
    expect(html).toContain('disabled=""');
    expect(html).toContain('<img');
    expect(html).toContain('src="/api/photos/abc.jpg?retry=1"');
  });
});

describe('PhotoZoom and History integration', () => {
  it('PAGE: PhotoZoom keeps FigureCell buttons when allowFullSize is omitted and adds 放大 when enabled', { meta: { guards: ['R320.46'] } }, () => {
    const fig = renderToStaticMarkup(<PhotoZoom url="/f.jpg" alt="配图：q" zoomLabel="放大配图：q" closeLabel="关闭" thumbClass="figure-thumb" dialogClass="figure-zoom" onError={() => undefined} />);
    expect(fig).not.toContain('>放大<');
    expect(fig).not.toContain('>缩小<');
    expect(fig).toContain('class="figure-thumb"');
    expect(fig).toContain('class="figure-zoom"');
    const page = renderToStaticMarkup(<PhotoZoom url="/p.jpg" alt="作业照片：q" zoomLabel="放大作业照片：q" closeLabel="关闭" thumbClass="photo-thumb" dialogClass="photo-zoom" allowFullSize onError={() => undefined} />);
    expect(page).toContain('>放大<');
    expect(page).toContain('>关闭<');
  });

  it('PAGE: History renders PhotoCell under the date line even when FIGURES_ENABLED is off', { meta: { guards: ['R320.47'] } }, () => {
    const out = historyHtml([withPhoto]);
    const dateAt = out.indexOf('2026-12-25');
    const photoAt = out.indexOf('photo-thumb');
    expect(dateAt).toBeGreaterThan(-1);
    expect(photoAt).toBeGreaterThan(dateAt);
    expect(out).not.toContain('figure-thumb');
  });

  it('PAGE: History leaves photo-less rows clean when FIGURES_ENABLED is off', { meta: { guards: ['R320.48'] } }, () => {
    const out = historyHtml([withoutPhoto]);
    expect(out).not.toContain('photo-thumb');
    expect(out).not.toContain('figure-thumb');
    expect(out).toContain('8 + 5 =');
  });
});

describe('attempt photo api helpers', () => {
  it('PAGE: putAttemptPhoto and deleteAttemptPhoto call the section 4 endpoints with jpeg body', { meta: { guards: ['R320.49'] } }, async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetcher);
    await putAttemptPhoto('a/1', 'BASE64DATA');
    await deleteAttemptPhoto('a/1');
    expect(fetcher).toHaveBeenNthCalledWith(1, '/api/attempts/a%2F1/photo', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image: 'BASE64DATA', mime: 'image/jpeg' }),
    });
    expect(fetcher).toHaveBeenNthCalledWith(2, '/api/attempts/a%2F1/photo', { method: 'DELETE' });
  });
});
