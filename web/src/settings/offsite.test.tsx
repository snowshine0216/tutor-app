import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OffsiteView } from './OffsiteSection';
import { formatSgTime, offsiteWarnings } from './offsite-view';
import { MemoryRouter } from 'react-router';
import { Trace } from '../pages/Trace';

describe('PAGE: offsite backup settings view', () => {
  it('PAGE: formats dates in Asia/Singapore regardless of local zone', () => {
    expect(formatSgTime('2026-12-25T19:45:00.000Z')).toBe('2026/12/26 03:45');
    expect(formatSgTime('2026-12-25T04:15:00.000Z')).toBe('2026/12/25 12:15');
  });

  it('PAGE: returns exact warning messages for database, photos, both and null', () => {
    expect(offsiteWarnings(null)).toEqual([]);
    expect(offsiteWarnings('database')).toEqual(['备份超过 48 小时没有成功，请检查服务器。']);
    expect(offsiteWarnings('photos')).toEqual(['照片备份超过 8 天没有成功，请检查服务器。']);
    expect(offsiteWarnings('both')).toEqual([
      '备份超过 48 小时没有成功，请检查服务器。',
      '照片备份超过 8 天没有成功，请检查服务器。',
    ]);
  });

  it('PAGE: renders 未设置, Singapore dates, warnings in error style, and 读不到备份状态 on failure', () => {
    expect(renderToStaticMarkup(<OffsiteView state={{ kind: 'unset' }} />)).toContain('未设置');
    const errHtml = renderToStaticMarkup(<OffsiteView state={{ kind: 'error' }} />);
    expect(errHtml).toContain('读不到备份状态');
    expect(errHtml).toContain('class="bad"');
    expect(errHtml).not.toContain('未设置');
    const okHtml = renderToStaticMarkup(<OffsiteView state={{
      kind: 'loaded',
      status: { setUp: true, database: { at: '2026-12-25T19:45:00.000Z' }, photos: null, warning: 'photos' },
    }} />);
    expect(okHtml).toContain('2026/12/26 03:45');
    expect(okHtml).toContain('暂无');
    expect(okHtml).toContain('class="bad"');
    expect(okHtml).toContain('照片备份超过 8 天没有成功，请检查服务器。');
  });

  it('PAGE: 调用记录 states the 14-day server and 90/35-day encrypted off-server retention limits', () => {
    const html = renderToStaticMarkup(<MemoryRouter><Trace /></MemoryRouter>);
    expect(html).toContain('每晚服务器备份最多保留 14 天；加密的异地备份中，文字最多保留 90 天，照片最多保留 35 天。');
  });
});
