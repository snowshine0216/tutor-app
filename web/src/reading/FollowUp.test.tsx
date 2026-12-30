import { afterEach, expect, it, vi } from 'vitest';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FollowUp } from './FollowUp';
import { EMPTY } from '../talk/captions';

const state = vi.hoisted(() => ({ values: new Map<number, unknown>(), index: 0, submitting: { current: false } }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useRef: () => state.submitting,
  useContext: () => null,
  useCallback: (fn: unknown) => fn,
  useState: (initial: unknown) => {
    const index = state.index++;
    const current = state.values.has(index) ? state.values.get(index) : initial;
    return [current, (next: unknown) => {
      const prev = state.values.has(index) ? state.values.get(index) : initial;
      state.values.set(index, typeof next === 'function' ? (next as (p: unknown) => unknown)(prev) : next);
    }];
  },
}));
vi.mock('../tutor', () => ({ useTutor: () => ({ tutorName: '喵老师', stopSpeech: vi.fn() }) }));

const FINISH_FIRST = '先把作业写完，再来检查吧。';
const NETWORK_FAILURE = '连接服务器失败，问题没有发送成功。请检查网络后重试。';

type Control = {
  children?: ReactNode; type?: string; onChange: (e: { target: { value: string } }) => void;
  onSubmit: (e: { preventDefault: () => void }) => void; onClick: () => void;
};
const controls = (node: ReactNode): ReactElement<Control>[] => Children.toArray(node).flatMap((child) =>
  isValidElement<Control>(child) ? [child, ...controls(child.props.children)] : []);

const fixture = () => {
  const chat = {
    phase: 'idle', captions: EMPTY, error: '', voiceStarts: 0,
    start: () => { chat.voiceStarts += 1; chat.error = FINISH_FIRST; },
  };
  const render = () => {
    state.index = 0;
    return FollowUp({ id: 'lesson', chat: { ...chat } as Parameters<typeof FollowUp>[0]['chat'] });
  };
  controls(render()).find((el) => el.type === 'input')!.props.onChange({ target: { value: '怎么做' } });
  const ask = () => controls(render()).find((el) => el.type === 'form')!.props.onSubmit({ preventDefault: vi.fn() });
  const tapVoice = () => controls(render()).find((el) => el.type === 'button' && el.props.type === 'button')!.props.onClick();
  return { ask, tapVoice, startVoice: chat.start, html: () => renderToStaticMarkup(render()) };
};

afterEach(() => { state.values.clear(); vi.unstubAllGlobals(); });

it('shows the latest voice refusal after a typed question fails', { meta: { guards: ['R368.11'] } }, async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const page = fixture();
  const rejectTyped = async () => { page.ask(); await expect.poll(page.html).toContain(NETWORK_FAILURE); };
  await rejectTyped();
  page.tapVoice();
  expect(page.html()).toContain(FINISH_FIRST);
  expect(page.html()).not.toContain(NETWORK_FAILURE);
  await rejectTyped();
  page.startVoice();
  expect(page.html()).toContain(FINISH_FIRST);
  expect(page.html()).not.toContain(NETWORK_FAILURE);
});

it('clears the old voice refusal when a typed question starts', { meta: { guards: ['R368.12'] } }, async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const page = fixture();
  page.startVoice();
  expect(page.html()).toContain(FINISH_FIRST);
  page.ask();
  expect(page.html()).not.toContain(FINISH_FIRST);
  await expect.poll(page.html).toContain(NETWORK_FAILURE);
});
