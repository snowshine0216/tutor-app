import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import type { LearnerSummary } from '../api';

const query = { subject: 'math', from: '2026-12-01', to: '2026-12-20', page: '2', result: 'wrong' };
const summary: LearnerSummary = {
  total: 0, accuracy: null, days14: 0, weakest: null, bySkill: [], historySkills: [], errors: [], recentMistakes: [], reviewFirst: [],
};

vi.mock('../api', () => ({ getSummary: vi.fn(), getAttempts: vi.fn() }));
vi.mock('../list/useListQuery', () => ({
  useListQuery: () => ({ query, change: vi.fn(), clear: vi.fn(), page: vi.fn() }),
}));
vi.mock('react-router', async (orig) => ({
  ...(await orig<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  let slot = 0;
  return {
    ...actual,
    useEffect: () => undefined,
    useState: (init: unknown) => {
      const i = slot++;
      // State slots: selected, editing, revision, status, busy, settings, summary, history.
      if (i === 6) return [{ value: summary, failed: false }, vi.fn()];
      if (i === 7) return [{ value: { rows: [], total: 0, page: 1, size: 20 }, failed: false }, vi.fn()];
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

it('passes active dashboard filters to the explained questions section', { meta: { guards: ['R363.25'] } }, () => {
  const tree = Dashboard();
  const section = findEl(tree, el => el.type === ExplainedQuestions);
  expect(section?.props.filters).toEqual({ subject: 'math', from: '2026-12-01', to: '2026-12-20' });
  expect(section?.key).toBe('subject=math&from=2026-12-01&to=2026-12-20');
});
