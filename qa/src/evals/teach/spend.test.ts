import { expect, it, vi } from 'vitest';
import type { BrainProvider } from '../../../../backend/src/brain/types';
import { teachSpend } from './spend';

it('EVAL: charges a cut-off call before the next budget check and ignores late settlement', { meta: { guards: ['R367.66'] } }, async () => {
  const late = Promise.withResolvers<Awaited<ReturnType<BrainProvider['complete']>>>();
  const complete = vi.fn<BrainProvider['complete']>(() => late.promise);
  const clock = () => new Date('2026-12-27T06:00:00Z');
  const tracked = teachSpend({ id: 'deepseek', model: 'deepseek-flash', complete }, 0.0006, 7.1, clock);
  const controller = new AbortController();
  const request = { prompt: 'Question?', effort: 'off' as const, maxTokens: 100, signal: controller.signal };
  const pending = tracked.provider.complete(request);
  controller.abort();
  await expect(pending).rejects.toThrow(/cut off/);
  const fallbackUsage = ((109 * 0.15 + 100 * 0.6) * 7.1) / 1e6;
  expect(tracked.spentCny()).toBeCloseTo(fallbackUsage, 8);
  await expect(tracked.provider.complete({ ...request, signal: undefined })).rejects.toThrow(/budget/);
  expect(complete).toHaveBeenCalledOnce();
  late.resolve({ text: '', latencyMs: 100, usage: { inputTokens: 9, outputTokens: 1, cachedInputTokens: 0 } });
  await late.promise;
  expect(tracked.spentCny()).toBeCloseTo(fallbackUsage, 8);
  expect(tracked.cutOffCalls()).toBe(1);
});
