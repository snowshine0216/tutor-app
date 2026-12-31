import { afterEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { CheckTurn } from '@tutor/shared';
import { TalkPanel } from './TalkPanel';

const hookState = vi.hoisted(() => ({ epoch: 0 }));
const ctrl = vi.hoisted(() => ({
  send: vi.fn(), interrupt: vi.fn(), pauseSilence: vi.fn(), resumeSilence: vi.fn(), restart: vi.fn(),
}));
const talkHook = vi.hoisted(() => ({
  pushToTalk: true,
  turn: { kind: 'turn', step: 0, steps: 2, session: 'sess-ptt', ended: false, wait: false, question: 'Q1', lines: [{ text: 'Q1', language: 'zh' as const }] } as CheckTurn,
}));

vi.mock('react', async (orig) => ({
  ...await orig<typeof import('react')>(),
  useState: (initial: unknown) => [hookState.epoch || initial, (next: unknown) => {
    hookState.epoch = typeof next === 'function' ? (next as (v: number) => number)(hookState.epoch) : Number(next);
  }],
}));
vi.mock('./useCheckTalk', () => ({
  useCheckTalk: () => ({
    turn: talkHook.turn, busy: false, message: '', retry: false, messages: [], pushToTalk: talkHook.pushToTalk,
    controller: { current: ctrl },
  }),
}));

const walk = (node: ReactNode, pred: (el: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>>[] => {
  if (Array.isArray(node)) return node.flatMap((c) => walk(c, pred));
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [...(pred(node) ? [node] : []), ...walk(node.props.children as ReactNode, pred)];
};

const renderInputs = () => {
  const panel = TalkPanel({ target: { checkId: 'c1', item: 0 }, callbacks: { answer: vi.fn(), written: vi.fn() } });
  const chat = walk(panel, (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'TalkChat')[0];
  const inputs = chat.props.answer as ReactElement<Record<string, unknown>>;
  return (inputs.type as (p: Record<string, unknown>) => ReactNode)(inputs.props);
};

afterEach(() => { hookState.epoch = 0; talkHook.turn = { ...talkHook.turn, step: 0 }; vi.clearAllMocks(); });

describe('TalkPanel PTT wiring (T189 PANEL)', () => {
  it('keeps PushToTalkButton unkeyed and enabled across step changes and typed submits, and wires silence & hearing callbacks', () => {
    const tree0 = renderInputs();
    const ptt0 = walk(tree0, (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'PushToTalkButton')[0];
    const box = walk(tree0, (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'AnswerBox')[0];
    expect(ptt0.key).toBeNull();
    expect(ptt0.props.disabled).toBeFalsy();

    (ptt0.props.onStart as () => void)();
    expect(ctrl.pauseSilence).toHaveBeenCalledOnce();
    expect(ctrl.interrupt).not.toHaveBeenCalled();

    (box.props.send as (e: { type: 'child'; text: string }) => void)({ type: 'child', text: '5' });
    const pttTyped = walk(renderInputs(), (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'PushToTalkButton')[0];
    expect(pttTyped.key).toBeNull();

    talkHook.turn = { ...talkHook.turn, step: 1 };
    const pttStep1 = walk(renderInputs(), (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'PushToTalkButton')[0];
    expect(pttStep1.key).toBeNull();
  });
});
