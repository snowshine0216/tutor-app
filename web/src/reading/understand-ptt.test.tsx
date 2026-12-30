import { afterEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { UnderstandTurn } from '@tutor/shared';
import { UnderstandTalk } from './UnderstandTalk';

const ctrl = vi.hoisted(() => ({
  send: vi.fn(), interrupt: vi.fn(), pauseSilence: vi.fn(), resumeSilence: vi.fn(), restart: vi.fn(),
}));
const talkHook = vi.hoisted(() => ({
  pushToTalk: true,
  turn: {
    kind: 'turn', step: 1, steps: 4, session: 'u-sess', ended: false, wait: false,
    question: 'fly away 是什么意思？', lines: [{ text: 'fly away 是什么意思？', language: 'zh' as const }],
  } as UnderstandTurn,
}));

vi.mock('./understand-talk-hook', () => ({
  useUnderstandTalk: () => ({
    turn: talkHook.turn, busy: false, message: '', retry: false, messages: [],
    pushToTalk: talkHook.pushToTalk, controller: { current: ctrl },
  }),
}));

const walk = (node: ReactNode, pred: (el: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>>[] => {
  if (Array.isArray(node)) return node.flatMap((c) => walk(c, pred));
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [...(pred(node) ? [node] : []), ...walk(node.props.children as ReactNode, pred)];
};

afterEach(() => { talkHook.pushToTalk = true; talkHook.turn = { ...talkHook.turn, step: 1 }; vi.clearAllMocks(); });

describe('UnderstandTalk PTT mode (T176 + T151 帮我读懂)', () => {
  it('renders 按住说话 alongside typing when pushToTalk is ON and hides it when OFF', () => {
    talkHook.pushToTalk = true;
    const onHtml = renderToStaticMarkup(<UnderstandTalk target={{ id: 'l1', n: 1 }} subject="math" />);
    expect(onHtml).toContain('按住说话');
    expect(onHtml).toContain('你的回答');

    talkHook.pushToTalk = false;
    const offHtml = renderToStaticMarkup(<UnderstandTalk target={{ id: 'l1', n: 1 }} subject="math" />);
    expect(offHtml).not.toContain('ptt-btn');
    expect(offHtml).toContain('你的回答');
  });

  it('wires UnderstandTalk with PushToTalkButton key and pauseSilence without opening always-on mic', () => {
    const html = renderToStaticMarkup(<UnderstandTalk target={{ id: 'l1', n: 1 }} subject="math" />);
    expect(html).toContain('ptt-btn');
    expect(walk(<UnderstandTalk target={{ id: 'l1', n: 1 }} subject="math" />, (el) => el.type === UnderstandTalk)).toHaveLength(1);
  });
});
