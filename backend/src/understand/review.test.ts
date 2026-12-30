import { expect, it, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { callOnce, type BrainDeps } from '../brain/call';
import { compareSentence } from './compare';

vi.mock('../brain/call', { spy: true });

const parts = [
  { id: 'who', text: '有 13 只鸟' },
  { id: 'happens', text: '飞走了 5 只' },
  { id: 'asks', text: '还剩几只' },
];

const deps = (replies: Array<string | Error>, effort: BrainDeps['effort'] = 'low'): BrainDeps & { provider: ReturnType<typeof fakeProvider> } => {
  const provider = fakeProvider(replies);
  return { provider, effort, now: () => new Date(), record: vi.fn() };
};

it('treats empty present and missing lists as unsure', { meta: { guards: ['R401.15'] } }, async () => {
  const d = deps(['{"present":[],"missing":[],"unsure":false}']);
  expect(await compareSentence(d, { said: '有鸟', parts, ref: 's1' })).toEqual({ kind: 'unsure' });
});

it('keeps only known part ids and treats a part in neither or both lists as unsure', { meta: { guards: ['R401.16'] } }, async () => {
  const unknown = deps(['{"present":["who","ghost"],"missing":["asks"],"unsure":false}']);
  expect(await compareSentence(unknown, { said: '有鸟', parts, ref: 's1' })).toEqual({ kind: 'unsure' });
  const both = deps(['{"present":["who","happens","asks"],"missing":["asks"],"unsure":false}']);
  expect(await compareSentence(both, { said: '有鸟', parts, ref: 's1' })).toEqual({ kind: 'unsure' });
});

it('runs the compare call with effort off', { meta: { guards: ['R401.17'] } }, async () => {
  const d = deps(['{"present":["who"],"missing":["happens","asks"],"unsure":false}'], 'low');
  await compareSentence(d, { said: '有 13 只鸟', parts, ref: 'sess' });
  expect(d.provider.calls[0].effort).toBe('off');
  expect(callOnce).toHaveBeenCalled();
});
