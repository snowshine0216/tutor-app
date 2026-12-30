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

const deps = (replies: Array<string | Error>): BrainDeps & { provider: ReturnType<typeof fakeProvider> } => {
  const provider = fakeProvider(replies);
  return { provider, effort: 'off', now: () => new Date(), record: vi.fn() };
};

it('returns which parts are present and which are missing', { meta: { guards: ['R400.29'] } }, async () => {
  const d = deps(['{"present":["who","happens"],"missing":["asks"],"unsure":false}']);
  expect(await compareSentence(d, { said: '有鸟，飞走了', parts, ref: 's1' }))
    .toEqual({ kind: 'parts', present: ['who', 'happens'], missing: ['asks'] });
});

it('treats an unsure or failed call as unsure and never retries', { meta: { guards: ['R400.30'] } }, async () => {
  const unsure = deps(['{"unsure":true}']);
  expect(await compareSentence(unsure, { said: '嗯', parts, ref: 's1' })).toEqual({ kind: 'unsure' });
  const failed = deps([new Error('down')]);
  expect(await compareSentence(failed, { said: '嗯', parts, ref: 's1' })).toEqual({ kind: 'unsure' });
  expect(failed.provider.calls).toHaveLength(1);
  expect(failed.provider.calls[0].maxRetries).toBe(0);
});

it('labels the call read-understand and keeps the text private', { meta: { guards: ['R400.31'] } }, async () => {
  const d = deps(['{"present":["who"],"missing":["happens","asks"]}']);
  await compareSentence(d, { said: '有 13 只鸟', parts, ref: 'sess' });
  expect(callOnce).toHaveBeenCalledWith(
    expect.objectContaining({ privateText: true }),
    expect.objectContaining({ maxRetries: 0 }),
    { purpose: 'read-understand', ref: 'sess' },
    expect.any(Function),
    expect.anything(),
  );
});

it('tells the model that a near meaning counts, and what counts as saying what the question asks', { meta: { guards: ['R404.13'] } }, async () => {
  const d = deps(['{"present":["who","happens","asks"],"missing":[]}']);
  await compareSentence(d, { said: '13 减 5 得多少', parts, ref: 's1' });
  expect(d.provider.calls[0].prompt).toContain('意思差不多就算说到');
  expect(d.provider.calls[0].prompt).toContain('“得多少”');
});

it('counts an asking word in her sentence as saying what the question asks', { meta: { guards: ['R404.15'] } }, async () => {
  const missed = '{"present":["who","happens"],"missing":["asks"]}';
  expect(await compareSentence(deps([missed]), { said: '13 减 5 得多少', parts, ref: 's1' })).toEqual({ kind: 'parts', present: ['who', 'happens', 'asks'], missing: [] });
  expect(await compareSentence(deps([missed]), { said: '13 只鸟，飞走 5 只', parts, ref: 's1' })).toMatchObject({ missing: ['asks'] });
});
