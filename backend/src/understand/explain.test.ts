import { expect, it, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { callOnce, type BrainDeps } from '../brain/call';
import { explainWord } from './explain';
import type { UnderstandItem } from '@tutor/shared';

const birdsItem = (): UnderstandItem => ({
  id: 'photo', n: 1, subject: 'math',
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [], keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
  parts: [{ id: 'who', text: '有 13 只鸟' }, { id: 'happens', text: '飞走了 5 只' }, { id: 'asks', text: '还剩几只' }],
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', answer: '8',
});

vi.mock('../brain/call', { spy: true });

const deps = (replies: Array<string | Error>, effort: BrainDeps['effort'] = 'low'): BrainDeps & { provider: ReturnType<typeof fakeProvider> } => {
  const provider = fakeProvider(replies);
  return { provider, effort, now: () => new Date(), record: vi.fn() };
};

it('explains one word in this question and keeps the call private with effort off', { meta: { guards: ['R401.21'] } }, async () => {
  const d = deps(['{"line":"birds 是鸟。"}']);
  expect(await explainWord(d, { word: 'birds', item: birdsItem(), ref: 's1' })).toBe('birds 是鸟。');
  expect(d.provider.calls[0].effort).toBe('off');
  expect(callOnce).toHaveBeenCalledWith(expect.objectContaining({ privateText: true }), expect.objectContaining({ maxRetries: 0 }), { purpose: 'read-understand', ref: 's1' }, expect.any(Function), expect.anything());
});

it('drops a failed, leaking or whole-meaning word line', { meta: { guards: ['R401.22'] } }, async () => {
  expect(await explainWord(deps([new Error('down')]), { word: 'birds', item: birdsItem(), ref: 's1' })).toBeNull();
  expect(await explainWord(deps(['{"line":"答案是 8。"}']), { word: 'birds', item: birdsItem(), ref: 's1' })).toBeNull();
  expect(await explainWord(deps(['{"line":"有 13 只鸟，飞走了 5 只，还剩几只？"}']), { word: 'birds', item: birdsItem(), ref: 's1' })).toBeNull();
});
