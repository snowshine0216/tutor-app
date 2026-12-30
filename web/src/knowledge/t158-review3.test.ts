import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptRow } from '../api';
import type { Store } from '../keep';

const rt = vi.hoisted(() => ({
  refs: [] as { current: unknown }[], effects: [] as Array<() => unknown>, r: 0,
  store: { all: {} as Record<string, unknown> },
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
  getAttempts: vi.fn(async () => ({ rows: [row('a1', '改后的题')], total: 1, size: 100 })),
}));
vi.mock('../keep', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../keep')>()),
  useOptionalKeepStore: () => ({
    all: rt.store.all as Store,
    read: () => rt.store.all as Store,
    set: (k: string, u: unknown) => { rt.store.all[k] = typeof u === 'function' ? (u as (p: unknown) => unknown)(rt.store.all[k]) : u; },
    update: (fn: (all: Store) => Store) => { rt.store.all = { ...(fn(rt.store.all as Store) as Record<string, unknown>) }; },
  }),
}));

import { WorksheetDraftSync } from './WorksheetDraftSync';
import type { WorksheetDraft } from './worksheet-photos';

const row = (id: string, question: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'homework', subject: 'math', skill: '加法',
  question, student: '1', correct: '2', right: false, err: 'careless',
});

const draftOf = (): WorksheetDraft => ({
  draftId: 'd-1', selected: [row('a1', '原题')], count: 6, difficulty: 'challenge', requirements: '保留要求',
  options: { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true },
  tickedUrls: [], uploads: [{ id: 'u1', dataUrl: 'data:image/jpeg;base64,AAA', base64: 'AAA' }],
});

const runSync = async (revision: number, onRestore: (d: WorksheetDraft) => void, onPrune?: (ids: string[]) => void) => {
  rt.r = 0; rt.effects.length = 0;
  WorksheetDraftSync({ revision, onRestore, onPrune });
  for (const fx of rt.effects) fx();
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => { rt.refs.length = 0; rt.effects.length = 0; rt.r = 0; rt.store.all = {}; });

describe('F158.19 WorksheetDraftSync mount-only restore', () => {
  it('restores a saved draft only on initial mount and never flickers back on later refreshes', { meta: { guards: ['R395.30'] } }, async () => {
    const onRestore = vi.fn(), onPrune = vi.fn();
    await runSync(0, onRestore, onPrune);
    expect(onRestore).not.toHaveBeenCalled();

    rt.store.all['worksheet.draft'] = draftOf();
    await runSync(1, onRestore, onPrune);
    expect(onRestore).not.toHaveBeenCalled();
    expect(onPrune).not.toHaveBeenCalled();
    expect(rt.store.all['worksheet.draft']).toEqual({ ...draftOf(), selected: [row('a1', '改后的题')] });
  });
});
