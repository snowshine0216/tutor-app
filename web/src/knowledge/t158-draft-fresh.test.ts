import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type AttemptRow } from '../api';
import { KeepProvider, type Store } from '../keep';
import { practiceForSelection } from '../dashboard/selection';

const rt = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  effects: [] as Array<() => unknown>,
  r: 0,
  store: { all: {} as Record<string, unknown> },
  getAttempts: vi.fn(),
  getAttempt: vi.fn(),
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useRef: (init: unknown) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++]; },
    useEffect: (fn: () => unknown) => { rt.effects.push(fn); },
  };
});
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getAttempts: rt.getAttempts,
}));
vi.mock('../dashboard/attempt-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../dashboard/attempt-api')>()),
  getAttempt: rt.getAttempt,
}));
vi.mock('../keep', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../keep')>()),
  useOptionalKeepStore: () => ({
    all: rt.store.all as Store,
    read: () => rt.store.all as Store,
    set: (k: string, u: unknown) => {
      rt.store.all[k] = typeof u === 'function' ? (u as (p: unknown) => unknown)(rt.store.all[k]) : u;
    },
    update: (fn: (all: Store) => Store) => {
      rt.store.all = { ...(fn(rt.store.all as Store) as Record<string, unknown>) };
    },
  }),
}));

import { replaceRowInDraft, syncWorksheetDraft } from './draft-rows';
import { WorksheetDraftSync } from './WorksheetDraftSync';
import { WorksheetOptions } from './WorksheetOptions';
import { shouldClearDraft, type WorksheetDraft } from './worksheet-photos';

const rowOf = (id: string, over: Partial<AttemptRow> = {}): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'added', added: 'wrong', subject: 'math', skill: '旧知识点',
  question: `旧题 ${id}`, student: '1', correct: '2', right: false, err: 'careless', ...over,
});

const draftOf = (selected: AttemptRow[], tickedUrls: string[] = []): WorksheetDraft => ({
  draftId: 'd-1', selected, count: 8, difficulty: 'challenge', requirements: '保留要求',
  options: { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true },
  tickedUrls, uploads: [{ id: 'u1', dataUrl: 'data:image/jpeg;base64,UP1', base64: 'UP1' }],
});

const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

const runSync = async (props: Parameters<typeof WorksheetDraftSync>[0]) => {
  rt.r = 0; rt.effects.length = 0;
  WorksheetDraftSync(props);
  for (const fx of rt.effects) fx();
  await flush();
};

beforeEach(() => {
  rt.refs.length = 0; rt.effects.length = 0; rt.r = 0; rt.store.all = {};
  rt.getAttempts.mockReset(); rt.getAttempt.mockReset();
});

describe('F158.22 worksheet draft keeps current rows', () => {
  it('refreshes draft and selection from page 1 and single-row fetch while keeping wishes, uploads and unchanged ticks', { meta: { guards: ['R395.34'] } }, async () => {
    const r1 = rowOf('a1', { photo: { url: '/api/photos/p1.jpg' } });
    const r2 = rowOf('a2', { photo: { url: '/api/photos/p2.jpg' } });
    const r3 = rowOf('a3', { photo: { url: '/api/photos/p3.jpg' } });
    const r4 = rowOf('a4', { photo: { url: '/api/photos/p4.jpg' } });
    const r1New = rowOf('a1', { question: '新题 a1', student: '3', correct: '4', skill: '新知识点', added: 'saved', right: true, err: '', photo: { url: '/api/photos/p1.jpg' } });
    const r2New = rowOf('a2', { question: '新题 a2', photo: { url: '/api/photos/p2-new.jpg' } });
    const r3New = rowOf('a3', { question: '另一设备改过 a3', correct: '9' }); // photo removed on another device
    rt.store.all['worksheet.draft'] = draftOf([r1, r2, r3, r4], ['/api/photos/p1.jpg', '/api/photos/p2.jpg', '/api/photos/p3.jpg', '/api/photos/p4.jpg']);
    rt.getAttempts.mockResolvedValue({ rows: [r1New, r2New], total: 150, size: 100 });
    rt.getAttempt.mockImplementation(async (id: string) => {
      if (id === 'a3') return { ...r3New, topics: [1] };
      if (id === 'a4') throw new ApiError(404, { code: 'not_found' });
      throw new Error(`unexpected ${id}`);
    });
    const onRestore = vi.fn(), onPrune = vi.fn();
    await runSync({ onRestore, onPrune });
    const saved = rt.store.all['worksheet.draft'] as WorksheetDraft;
    expect(saved.selected.map((r) => [r.id, r.question, r.correct, r.skill, r.added, r.photo?.url ?? ''])).toEqual([
      ['a1', '新题 a1', '4', '新知识点', 'saved', '/api/photos/p1.jpg'],
      ['a2', '新题 a2', '2', '旧知识点', 'wrong', '/api/photos/p2-new.jpg'],
      ['a3', '另一设备改过 a3', '9', '旧知识点', 'wrong', ''],
    ]);
    expect(saved.tickedUrls).toEqual(['/api/photos/p1.jpg']);
    expect([saved.requirements, saved.difficulty, saved.count, saved.uploads.length]).toEqual(['保留要求', 'challenge', 8, 1]);
    expect(onPrune).toHaveBeenCalledWith(['a4']);
  });

  it('keeps draft untouched without false delete when the check fails and detects mixed subjects or edited-to-right', { meta: { guards: ['R395.35'] } }, async () => {
    const r1 = rowOf('a1', { photo: { url: '/api/photos/p1.jpg' } });
    const r2 = rowOf('a2', { photo: { url: '/api/photos/p2.jpg' } });
    const orig = draftOf([r1, r2], ['/api/photos/p1.jpg', '/api/photos/p2.jpg']);
    rt.store.all['worksheet.draft'] = orig;
    rt.getAttempts.mockRejectedValueOnce(new Error('offline'));
    const onPrune = vi.fn();
    await runSync({ onRestore: vi.fn(), onPrune });
    expect(rt.store.all['worksheet.draft']).toEqual(orig);
    expect(onPrune).not.toHaveBeenCalled();

    // 500 on single-row fetch keeps that row untouched too.
    rt.refs.length = 0; rt.store.all['worksheet.draft'] = orig;
    rt.getAttempts.mockResolvedValueOnce({ rows: [rowOf('a1', { subject: 'english', question: '英文题' })], total: 150, size: 100 });
    rt.getAttempt.mockRejectedValueOnce(new ApiError(500, { code: 'boom' }));
    await runSync({ onRestore: vi.fn(), onPrune });
    const mixed = rt.store.all['worksheet.draft'] as WorksheetDraft;
    expect(mixed.selected.map((r) => [r.id, r.subject])).toEqual([['a1', 'english'], ['a2', 'math']]);
    expect(practiceForSelection(mixed.selected)).toBeNull();
    expect(onPrune).not.toHaveBeenCalled();

    // Mixed subjects show an alert and disable send.
    const mixedHtml = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(KeepProvider, null,
      createElement(WorksheetOptions, { mistakes: mixed.selected, close: () => undefined }))));
    expect(mixedHtml).toMatch(/disabled=""[^>]*>生成练习单/);
    expect(mixedHtml).toContain('同一科目');

    // Editing the only question to 做对了 must NOT say 已被删除.
    const rightHtml = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(KeepProvider, null,
      createElement(WorksheetOptions, { mistakes: [], allDeleted: false, close: () => undefined } as never))));
    expect(rightHtml).not.toContain('已被删除');
    expect(rightHtml).toMatch(/disabled=""[^>]*>生成练习单/);
  });

  it('keeps the kept draft when sent and kept differ only in question text, answer, skill, subject or kind', { meta: { guards: ['R395.36'] } }, () => {
    const base = draftOf([rowOf('a1', { photo: { url: '/api/photos/p1.jpg' } })], ['/api/photos/p1.jpg']);
    expect(shouldClearDraft(draftOf(base.selected, base.tickedUrls), base)).toBe(true);
    const changes: Partial<AttemptRow>[] = [
      { question: '改了题干' }, { student: '8' }, { correct: '9' },
      { skill: '新技能' }, { subject: 'english' }, { added: 'saved', right: true, err: '' },
    ];
    for (const patch of changes) {
      const next = draftOf([rowOf('a1', { photo: { url: '/api/photos/p1.jpg' }, ...patch })], base.tickedUrls);
      expect(shouldClearDraft(next, base)).toBe(false);
    }

    // Immediate in-app edit updates the row, prunes unshared old photo, keeps shared photo tick and wishes.
    const shared = draftOf(
      [rowOf('a1', { photo: { url: '/api/photos/shared.jpg' } }), rowOf('a2', { photo: { url: '/api/photos/shared.jpg' } }), rowOf('a3', { photo: { url: '/api/photos/only3.jpg' } })],
      ['/api/photos/shared.jpg', '/api/photos/only3.jpg'],
    );
    const afterRight = replaceRowInDraft(shared, rowOf('a3', { added: 'right', right: true, err: '', photo: { url: '/api/photos/only3.jpg' } }));
    expect(afterRight.tickedUrls).toEqual(['/api/photos/shared.jpg']);
    expect(syncWorksheetDraft(afterRight, new Set(), new Map([['a1', rowOf('a1', { photo: { url: '/api/photos/new1.jpg' } })]])).tickedUrls).toEqual(['/api/photos/shared.jpg']);
    expect(afterRight.requirements).toBe('保留要求');
  });
});
