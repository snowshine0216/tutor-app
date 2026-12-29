import { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { ExplainedList, ExplainedQuestions } from './ExplainedQuestions';
import { deleteExplained, getExplained } from './explained-api';

const hooks = vi.hoisted(() => ({
  state: [] as unknown[], slot: 0, deps: [] as unknown[], pending: undefined as (() => void) | undefined,
}));
vi.mock('react', async orig => ({
  ...(await orig<typeof import('react')>()),
  useState: (init: unknown) => {
    const slot = hooks.slot++;
    if (!(slot in hooks.state)) hooks.state[slot] = init;
    const set = (next: unknown) => {
      hooks.state[slot] = typeof next === 'function' ? next(hooks.state[slot]) : next;
    };
    return [hooks.state[slot], set];
  },
  useEffect: (effect: () => void, deps: unknown[]) => {
    if (deps.length === hooks.deps.length && deps.every((dep, i) => Object.is(dep, hooks.deps[i]))) return;
    hooks.deps = deps;
    hooks.pending = effect;
  },
  useEffectEvent: (fn: unknown) => fn,
}));
vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('./explained-api', () => ({ deleteExplained: vi.fn(), getExplained: vi.fn() }));

const question = { id: 7, subject: 'english' as const, question: 'Can you see the dog?', day: '2026-12-27', count: 1 };
const onDeleted = vi.fn();
const props = { filters: {}, page: 1, onPage: vi.fn(), onDeleted };
const renderList = () => {
  hooks.slot = 0;
  const section = ExplainedQuestions(props);
  const list = Children.toArray(section.props.children).find(child => isValidElement(child) && child.type === ExplainedList);
  if (!isValidElement<Parameters<typeof ExplainedList>[0]>(list)) throw new Error('Missing explained list');
  return ExplainedList(list.props);
};

const findDelete = (node: ReactNode): (() => void) | undefined => Children.toArray(node).map(child => {
  if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(child)) return undefined;
  return child.type === 'button' && child.props.children === '删除' ? child.props.onClick : findDelete(child.props.children);
}).find(Boolean);

const load = async () => {
  hooks.pending?.();
  hooks.pending = undefined;
  await Promise.resolve();
};

afterEach(() => vi.unstubAllGlobals());

it('clicks delete and removes the explained question after confirmation', { meta: { guards: ['R363.33'] } }, async () => {
  vi.stubGlobal('window', { confirm: vi.fn(() => true) });
  vi.mocked(getExplained).mockResolvedValueOnce({ rows: [question], total: 1, page: 1, size: 20 })
    .mockResolvedValueOnce({ rows: [], total: 0, page: 1, size: 20 });
  vi.mocked(deleteExplained).mockResolvedValue({ deleted: true });
  ExplainedQuestions(props);
  await load();
  findDelete(renderList())?.();
  await Promise.resolve();
  expect(deleteExplained).toHaveBeenCalledWith(question.id);
  expect(onDeleted).toHaveBeenCalledOnce();
  renderList();
  await load();
  const html = renderToStaticMarkup(renderList());
  expect(html).toContain('还没有听过讲解的题。');
  expect(html).not.toContain(question.question);
});
