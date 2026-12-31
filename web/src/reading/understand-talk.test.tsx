import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UnderstandTurn } from '@tutor/shared';
import { UnderstandTalk } from './UnderstandTalk';

const ctrl = vi.hoisted(() => ({
  send: vi.fn(), interrupt: vi.fn(), pauseSilence: vi.fn(), resumeSilence: vi.fn(), restart: vi.fn(), retry: vi.fn(),
}));

const mockHook = vi.hoisted(() => ({
  turn: {
    kind: 'turn', session: 'u-1', step: 0, steps: 0, question: '', ended: false, wait: false,
    lines: [{ text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。', language: 'zh' as const }],
    words: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
  } as UnderstandTurn,
  messages: [{ who: 'tutor' as const, text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。' }] as Array<{ who: 'tutor' | 'child'; text: string }>,
  retry: false,
}));

vi.mock('react', async (orig) => ({
  ...await orig<typeof import('react')>(),
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
}));
vi.mock('./understand-talk-hook', () => ({
  useUnderstandTalk: () => ({
    turn: mockHook.turn, busy: false, message: '', retry: mockHook.retry,
    messages: mockHook.messages,
    pushToTalk: true, controller: { current: ctrl },
  }),
}));

const walk = (node: ReactNode, pred: (el: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>>[] => {
  if (Array.isArray(node)) return node.flatMap((c) => walk(c, pred));
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [...(pred(node) ? [node] : []), ...walk(node.props.children as ReactNode, pred)];
};

afterEach(() => {
  mockHook.retry = false;
  mockHook.turn = { ...mockHook.turn, failed: undefined };
  mockHook.messages = [{ who: 'tutor', text: mockHook.turn.lines[0]?.text ?? '' }];
  vi.clearAllMocks();
});

describe('UnderstandTalk free-chat UI (T190)', () => {
  it('renders no step dots, shows words open under opening, and keeps 再说一遍, 我不懂, 结束', () => {
    const html = renderToStaticMarkup(<MemoryRouter><UnderstandTalk target={{ id: 'l1', n: 1 }} subject="math" /></MemoryRouter>);
    expect(html).not.toContain('talk-dots');
    expect(html).not.toContain('lv-dots');
    expect(html).not.toContain('<details');
    expect(html).toContain('fly away 飞走');
    expect(html).toContain('left 剩下');
    expect(html).toContain('记为生词 fly away');
    expect(html).toContain('记为生词 left');
    expect(html).toContain('再说一遍');
    expect(html).toContain('我不懂');
    expect(html).toContain('结束');
  });

  it('closes the words list into a details element after her first message (F5)', () => {
    mockHook.messages = [
      { who: 'tutor', text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。' },
      { who: 'child', text: 'fly 是什么意思？' },
      { who: 'tutor', text: 'fly 是飞的意思。' },
    ];
    const html = renderToStaticMarkup(<MemoryRouter><UnderstandTalk target={{ id: 'l1', n: 1 }} subject="math" /></MemoryRouter>);
    expect(html).toContain('<details class="understand-words-box"><summary>这道题的生词（2 个）</summary>');
    expect(html).not.toMatch(/<details[^>]*\bopen\b/);
    expect(html).toContain('记为生词 fly away');
  });

  it('calls controller retry on 再试一次 when the turn failed instead of sending a legacy retry event', () => {
    mockHook.turn = { ...mockHook.turn, failed: true };
    const tree = UnderstandTalk({ target: { id: 'l1', n: 1 }, subject: 'math' });
    const chat = walk(tree, (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'TalkChat')[0];
    const actions = chat.props.actions as ReactElement<Record<string, unknown>>;
    const rendered = (actions.type as (p: Record<string, unknown>) => ReactNode)(actions.props);
    const retryBtn = walk(rendered, (el) => el.type === 'button' && el.props.children === '再试一次')[0];
    expect(retryBtn).toBeDefined();
    (retryBtn.props.onClick as () => void)();
    expect(ctrl.retry).toHaveBeenCalledOnce();
    expect(ctrl.send).not.toHaveBeenCalled();
    expect(ctrl.restart).not.toHaveBeenCalled();
  });
});
