import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AttemptRow } from '../api';
import { History } from './History';
import { figureCell, MISSING_LABEL, RETENTION_NOTE, showRetention } from './figure-cell';

vi.mock('../figure/enabled', () => ({ useFiguresEnabled: () => true })); // these are the figures-ON row tests; the off behaviour is in figure/flag-off.test.tsx

const base = { ts: 1, day: '2026-12-21', source: 'homework', subject: 'math', skill: '观察物体', student: '2', correct: '4', right: false, err: 'careless' } as const;
const row = (id: string, question: string, figure?: AttemptRow['figure']): AttemptRow => ({ ...base, id, question, ...(figure ? { figure } : {}) });
const visual = row('a1', '数一数，有几个正方体？', { available: true, url: '/api/attempts/a1/figure' });
const gap = row('a2', '数一数，有几个正方体？', { available: false, missing: true, occurrence: { scope: 'w2', occ: 1 } });
const text = row('a3', '8 + 5 =', { available: false });
const html = (rows: AttemptRow[]) => renderToStaticMarkup(<MemoryRouter><History rows={rows} refresh={() => undefined} /></MemoryRouter>);

describe('figure.display: row states', () => {
  it('figure.display: a visual row has a thumbnail button with its own url, alt text naming the question, and a modal dialog', { meta: { guards: ['R186.7'] } }, () => {
    const out = html([visual]);
    expect(figureCell(visual)).toMatchObject({ kind: 'image', url: '/api/attempts/a1/figure', alt: '配图：数一数，有几个正方体？' });
    expect(out).toContain('class="figure-thumb"');
    expect(out).toContain('aria-label="放大配图：数一数，有几个正方体？"');
    expect(out).toContain('src="/api/attempts/a1/figure"');
    expect(out).toContain('<dialog');
    expect(out).toContain('alt="配图：数一数，有几个正方体？"');
    expect(out).not.toContain(MISSING_LABEL);
  });
  it('figure.display: a known missing diagram shows 配图缺失 · 请补充原图 and a manual upload for its own occurrence', { meta: { guards: ['R186.8'] } }, () => {
    const out = html([gap]);
    expect(figureCell(gap)).toMatchObject({ kind: 'missing', label: '配图缺失 · 请补充原图', occurrence: { scope: 'w2', occ: 1 } });
    expect(out).toContain('配图缺失 · 请补充原图');
    expect(out).toContain('type="file"');
    expect(out).toContain('aria-label="补充原图：数一数，有几个正方体？"');
  });
  it('T107 review #13: an image that fails to load falls back to 配图缺失 · 请补充原图 with its occurrence, and only for that url', { meta: { guards: ['R200.4'] } }, () => {
    const failed = figureCell({ ...visual, figure: { ...visual.figure!, occurrence: { scope: 'w1', occ: 1 } } }, '/api/attempts/a1/figure');
    expect(failed).toMatchObject({ kind: 'missing', label: MISSING_LABEL, occurrence: { scope: 'w1', occ: 1 } });
    expect(figureCell(visual, '/api/attempts/other/figure')).toMatchObject({ kind: 'image', url: '/api/attempts/a1/figure' });
    expect(figureCell(visual)).toMatchObject({ kind: 'image' });
    expect(figureCell(visual, '/api/attempts/a1/figure')).toMatchObject({ kind: 'missing', label: MISSING_LABEL }); // no occurrence yet: the refreshed row supplies it
  });
  it('figure.display: a missing row without a known occurrence offers no upload (never guessed)', { meta: { guards: ['R186.9'] } }, () => {
    const out = html([row('a4', 'q', { available: false, missing: true })]);
    expect(out).toContain(MISSING_LABEL);
    expect(out).not.toContain('type="file"');
  });
  it('figure.display: an ordinary text-only row, and an old row with no figure field, are left alone', { meta: { guards: ['R186.10'] } }, () => {
    for (const r of [text, row('a5', '9 + 4 =')]) {
      expect(figureCell(r)).toEqual({ kind: 'none' });
      const out = html([r]);
      expect(out).not.toContain('mist-figure');
      expect(out).not.toContain(RETENTION_NOTE);
    }
  });
  it('figure.display: the retention note appears only when a row has a figure or a gap, and states the boundary', { meta: { guards: ['R186.11'] } }, () => {
    expect(showRetention([text])).toBe(false);
    expect(showRetention([text, gap])).toBe(true);
    expect(html([visual])).toContain(RETENTION_NOTE);
    expect(RETENTION_NOTE).toMatch(/删除记录.*一起删除/);
    expect(RETENTION_NOTE).toMatch(/清除调用记录不会删除/);
  });
});
