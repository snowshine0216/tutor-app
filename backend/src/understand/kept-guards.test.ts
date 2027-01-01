import { expect, it, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { callOnce, type BrainDeps } from '../brain/call';
import { answerUnderstandChat } from './chat';

vi.mock('../brain/call', { spy: true });

it('runs the chat call with effort off', { meta: { guards: ['R401.17'] } }, async () => {
  const provider = fakeProvider([JSON.stringify({ say: 'digit 就是数字。' })]);
  const d: BrainDeps = { provider, effort: 'low', now: () => new Date(), record: vi.fn() };
  await answerUnderstandChat(d, {
    item: {
      id: 'd1', n: 1, subject: 'math',
      sentence: 'Write a 2-digit number.',
      options: [], keywords: [], parts: [],
      meaning: '写一个两位数。', answer: '53',
    },
    ref: 'sess', history: [], newMessage: 'digit 什么意思',
    mustGiveWholeMeaning: false, simplerExplanation: false,
  });
  expect(provider.calls[0]!.effort).toBe('off');
  expect(callOnce).toHaveBeenCalled();
});
