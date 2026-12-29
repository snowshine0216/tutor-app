import { expect, it, vi } from 'vitest';
import { callCompletion, type BrainDeps } from '../brain/call';
import { correctHeard } from './correct';

vi.mock('../brain/call', { spy: true });

it('disables the image and diagnostic callbacks at the correction call boundary', { meta: { guards: ['R383.18'] } }, async () => {
  const deps: BrainDeps = {
    effort: 'off', record: vi.fn(), now: () => new Date(0),
    provider: { id: 'qwen', model: 'qwen3.8-flash', complete: async () => ({
      text: '{"text":"公园"}', latencyMs: 0, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 },
    }) },
    keepImage: vi.fn(), diagnostic: vi.fn(),
  };
  expect(await correctHeard(deps, '公圆', 'fixture')).toEqual({ text: '公园', corrected: true });
  expect(callCompletion).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ keepImage: undefined, diagnostic: undefined, privateText: true }),
    expect.anything(), expect.anything(), expect.anything(), expect.anything(),
  );
});
