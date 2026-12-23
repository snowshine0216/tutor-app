// F08: a paid note-pick run never passes its budget, the call in flight included (fake provider, no network).
import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { args, edges, made, reply } from './retrieval-fixture';
import { runLive } from './retrieval-live';

// Every reply reports `outputTokens`; 16,384 is all the request of the default model allows.
const costing = (outputTokens: number) => {
  const inner = fakeProvider([reply([1])]);
  const provider: BrainProvider = {
    ...inner,
    complete: async (req) => ({ ...(await inner.complete(req)), usage: { inputTokens: 2000, cachedInputTokens: 0, outputTokens } }),
  };
  return { inner, provider };
};
const run = async (budgetCny: number, outputTokens: number) => {
  const { inner, provider } = costing(outputTokens);
  const result = await runLive([made], { ...args(), budgetCny }, edges(provider).edges);
  return { ...result, asked: inner.calls.length };
};

describe('note-pick eval budget', () => {
  it('stops before a call that could pass the budget, when replies use all the output allowed', { meta: { guards: ['R245.1'] } }, async () => {
    const r = await run(0.1, 16_384); // one such call is about ¥0.072
    expect(r.spentCny).toBeLessThanOrEqual(0.1);
    expect(r.asked).toBe(1);
    expect(r.stopped).toMatch(/stopped at the budget: ¥0\.0\d+ is left of ¥0\.1, and one call can cost ¥0\.07\d+/);
    expect(r.results).toEqual([]);
  });
  it('starts calls while what is left covers the dearest one, and counts only what they cost', { meta: { guards: ['R245.2'] } }, async () => {
    const r = await run(0.1, 5000); // about ¥0.024 each: a third call would have under ¥0.072 left
    expect(r.asked).toBe(2);
    expect(r.spentCny).toBeGreaterThan(0.04);
    expect(r.spentCny).toBeLessThan(0.06);
    expect(r.records).toHaveLength(2);
  });
  it('makes no call when the budget is under one dearest call, though the estimate is within it', { meta: { guards: ['R245.3'] } }, async () => {
    const r = await run(0.04, 5000);
    expect([r.asked, r.spentCny]).toEqual([0, 0]);
    expect(r.stopped).toMatch(/¥0\.0400 is left of ¥0\.04/);
  });
  it('asks every case when the budget covers it', async () => {
    const r = await run(1, 16_384);
    expect([r.asked, r.stopped]).toEqual([4, undefined]);
  });
});
