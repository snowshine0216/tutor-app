import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import type { LearnerSummary } from '../api';

const query = { subject: 'math', from: '2026-12-01', to: '2026-12-20', page: '2', result: 'wrong' };
const summary: LearnerSummary = {
  total: 0, accuracy: null, days14: 0, weakest: null, bySkill: [], historySkills: [], errors: [], recentMistakes: [], reviewFirst: [],
};
const mocks = vi.hoisted(() => ({ query: {} as Record<string, string>, slot: 0, page: vi.fn(), explanations: undefined as unknown }));

vi.mock('../api', () => ({ getSummary: vi.fn(), getAttempts: vi.fn() }));
vi.mock('../list/useListQuery', () => ({
  useListQuery: () => ({ query: mocks.query, change: vi.fn(), clear: vi.fn(), page: mocks.page }),
}));
vi.mock('react-router', async (orig) => ({
  ...(await orig<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useEffect: () => undefined,
    useState: (init: unknown) => {
      const i = mocks.slot++;
      // State slots: selected, editing, revision, status, busy, settings, summary, history.
      if (i === 6) return [{ value: summary, failed: false }, vi.fn()];
      if (i === 7) return [{ value: { rows: [], total: 0, page: 1, size: 20 }, failed: false }, vi.fn()];
      if (init === undefined && mocks.explanations) return [mocks.explanations, vi.fn()];
      return [typeof init === 'function' ? (init as () => unknown)() : init, vi.fn()];
    },
  };
});

import { ExplainedQuestions } from './ExplainedQuestions';
import { Dashboard } from '../pages/Dashboard';

type Node = ReactElement<{ children?: unknown; [k: string]: unknown }>;
const findEl = (node: unknown, pred: (el: Node) => boolean): Node | undefined => {
  if (Array.isArray(node)) return node.map(c => findEl(c, pred)).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
  const el = node as Node;
  if (pred(el)) return el;
  const children = Array.isArray(el.props.children) ? el.props.children : [el.props.children];
  return children.map(c => findEl(c, pred)).find(Boolean);
};

beforeEach(() => {
  mocks.slot = 0;
  mocks.query = query;
  mocks.explanations = undefined;
  mocks.page.mockClear();
});

it('passes active dashboard filters to the explained questions section', { meta: { guards: ['R363.25'] } }, () => {
  const tree = Dashboard();
  const section = findEl(tree, el => el.type === ExplainedQuestions);
  expect(section?.props.filters).toEqual({ subject: 'math', from: '2026-12-01', to: '2026-12-20' });
  expect(section?.key).toBe('subject=math&from=2026-12-01&to=2026-12-20');
});

it('restores the explained page from the address with its own page control', { meta: { guards: ['R363.32'] } }, () => {
  mocks.query = { ...query, explainedPage: '3' };
  const section = findEl(Dashboard(), el => el.type === ExplainedQuestions);
  expect(section?.props.page).toBe(3);
  (section?.props.onPage as (page: number) => void)(4);
  expect(mocks.page).toHaveBeenCalledWith(4, 'explainedPage');
});

it('shows explained questions on an unfiltered dashboard before any answers are recorded', { meta: { guards: ['R363.34'] } }, () => {
  mocks.query = {};
  mocks.explanations = { rows: [{ id: 1, subject: 'math', question: '还剩几个苹果？', day: '2026-12-27', count: 1 }], total: 1, page: 1, size: 20 };
  const tree = Dashboard();
  expect(findEl(tree, el => el.type === ExplainedQuestions)?.props.filters).toEqual({});
  const html = renderToStaticMarkup(<MemoryRouter>{tree}</MemoryRouter>);
  expect(html).toContain('没有符合条件的记录。');
  expect(html).toContain('还剩几个苹果？');
});
