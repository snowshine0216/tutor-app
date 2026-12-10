// Test double: a BrainProvider that replies from a script. Used by service and route tests.
import type { BrainProvider, CompleteRequest } from './types';

export const fakeProvider = (replies: Array<string | Error>, model = 'deepseek-flash'): BrainProvider & { calls: CompleteRequest[] } => {
  const calls: CompleteRequest[] = [];
  return {
    id: 'deepseek', model, calls,
    complete: async (req) => {
      calls.push(req);
      const next = replies[Math.min(calls.length - 1, replies.length - 1)];
      if (next instanceof Error) throw next;
      return { text: next ?? '', usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 500 }, latencyMs: 1234 };
    },
  };
};
