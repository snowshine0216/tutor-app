import { describe, it, expect, vi } from 'vitest';
import type { ReactNode } from 'react';

const calls: string[] = [];
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useState: (v: unknown) => [v, () => undefined],
    useRef: (v: unknown) => ({ current: v }),
    useEffect: () => undefined,
    useCallback: (fn: unknown) => fn,
  };
});
vi.mock('../voice/playback', () => ({ readAloud: (text: string) => calls.push(`readAloud:${text}`) }));
vi.mock('../tutor', () => ({ useTutor: () => ({ tutorName: '喵老师', childName: '', talk: () => undefined, think: () => undefined, say: () => undefined }) }));
vi.mock('../talk/useVoiceChat', () => ({
  useVoiceChat: () => ({
    phase: 'idle', activity: 'listening', error: '', notice: '', muted: false, bargeIn: true,
    captions: { lines: [], turns: 0 }, tools: { busy: [] },
    start: () => calls.push('chat.start'), stop: () => undefined, setMuted: () => undefined,
    interrupt: () => undefined, setBargeIn: () => undefined, answerTool: () => undefined, sendSheet: () => undefined,
  }),
}));

const findButton = (node: ReactNode, label: string): { props: { onClick?: () => void } } | null => {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) return node.map((c) => findButton(c, label)).find(Boolean) ?? null;
  const el = node as { type?: unknown; props?: { children?: ReactNode; onClick?: () => void } };
  if (el.type === 'button' && String(el.props?.children ?? '').includes(label)) return { props: el.props ?? {} };
  return findButton(el.props?.children, label);
};

describe('Talk page', () => {
  it('STOP: starting voice chat stops any active read-aloud line first', async () => {
    calls.length = 0;
    const { Talk } = await import('./Talk');
    const btn = findButton(Talk(), '开始聊天');
    expect(btn).not.toBeNull();
    btn!.props.onClick?.();
    expect(calls).toEqual(['readAloud:', 'chat.start']);
  });
});
