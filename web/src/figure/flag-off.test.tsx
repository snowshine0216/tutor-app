// FIGURES_ENABLED off (the production default): the page shows and does nothing figure related. The server tells the page
// through /api/settings (features.figures); until it says true the flag is off.
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VisualOccurrence } from '@tutor/shared';
import type { AttemptRow } from '../api';
import { History } from '../dashboard/History';
import { figureRows, MISSING_LABEL, RETENTION_NOTE } from '../dashboard/figure-cell';
import { blockers, emptyBindings, handOver, occurrencesFor, reduceBindings } from './binding';
import { figuresEnabled, loadFiguresFlag, setFiguresEnabled } from './enabled';
import { figureNotice } from './notice';

afterEach(() => { setFiguresEnabled(false); vi.unstubAllGlobals(); });

const settings = (features?: { figures: boolean }) => vi.fn(async () => new Response(JSON.stringify({ settings: {}, voices: [], efforts: [], models: [], ...(features ? { features } : {}) })));
const diagram: VisualOccurrence = { occ: 0, n: 1, part: '', figure: { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.3 }] } };
const base = { ts: 1, day: '2026-12-21', source: 'homework', subject: 'math', skill: '观察物体', student: '2', correct: '4', right: false, err: 'careless' } as const;
const row = (id: string, figure: AttemptRow['figure']): AttemptRow => ({ ...base, id, question: '数一数，有几个正方体？', figure });
const rows = [row('a1', { available: true, url: '/api/attempts/a1/figure' }), row('a2', { available: false, missing: true, occurrence: { scope: 'w', occ: 1 } })];
const html = (list: AttemptRow[]) => renderToStaticMarkup(<MemoryRouter><History rows={list} refresh={() => undefined} /></MemoryRouter>);

describe('FIGURES_ENABLED off: the flag reaches the page', () => {
  it('FIGURES_ENABLED off: the page flag is off by default and when /api/settings omits or denies it; only features.figures true turns it on', async () => {
    expect(figuresEnabled()).toBe(false);
    for (const features of [undefined, { figures: false }]) {
      vi.resetModules();
      vi.stubGlobal('fetch', settings(features));
      const fresh = await import('./enabled');
      expect(await fresh.loadFiguresFlag()).toBe(false);
    }
    vi.resetModules();
    vi.stubGlobal('fetch', settings({ figures: true }));
    const on = await import('./enabled');
    expect(await on.loadFiguresFlag()).toBe(true);
    expect(on.figuresEnabled()).toBe(true);
  });
  it('FIGURES_ENABLED off: a failed settings request leaves the flag off and can be retried', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await loadFiguresFlag()).toBe(false);
    expect(figuresEnabled()).toBe(false);
  });
});

describe('FIGURES_ENABLED off: state and reducers', () => {
  it('FIGURES_ENABLED off: no occurrence becomes a slot, nothing is due to stage and no wait notice appears', () => {
    const upload = vi.fn();
    const state = reduceBindings(emptyBindings, { type: 'scope', scope: 'w1', occurrences: occurrencesFor(false, [diagram]) });
    expect(state.slots).toEqual({});
    handOver(state, 'w1', new WeakSet(), upload);
    expect(upload).not.toHaveBeenCalled();
    expect(figureNotice(blockers(state))).toBe('');
  });
  it('FIGURES_ENABLED off: on, the same occurrence becomes a proposed slot (the control)', () => {
    const state = reduceBindings(emptyBindings, { type: 'scope', scope: 'w1', occurrences: occurrencesFor(true, [diagram]) });
    expect(Object.values(state.slots).map((s) => s.status)).toEqual(['proposed']);
  });
});

describe('FIGURES_ENABLED off: 答题记录', () => {
  it('FIGURES_ENABLED off: rows carry no figure and 答题记录 shows no thumbnail, 配图缺失, 补充原图 or retention note', () => {
    expect(figureRows(false, rows).every((r) => !('figure' in r))).toBe(true);
    const out = html(rows);
    for (const text of ['figure-thumb', 'figure-zoom', 'type="file"', MISSING_LABEL, '补充原图', '配图', RETENTION_NOTE]) expect(out).not.toContain(text);
    expect(out).toContain('数一数，有几个正方体？'); // the rows themselves are unchanged
  });
  it('FIGURES_ENABLED off: with the flag on the same rows show the figure (the control)', () => {
    setFiguresEnabled(true);
    expect(html(rows)).toContain('figure-thumb');
  });
});
