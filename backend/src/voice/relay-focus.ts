// Pure helper to read the last successful next_question move in a batch.
import type { ToolCall } from './seeduplex/events';
import type { ToolOutput } from './tools/runner';

export const nextFocusFrom = (calls: ToolCall[], out: ToolOutput[]): number | undefined =>
  calls.reduce<number | undefined>((last, c, i) => {
    if (c.name !== 'next_question') return last;
    const res = out[i]?.output as { moved?: boolean; n?: number } | undefined;
    return res?.moved && typeof res.n === 'number' ? res.n : last;
  }, undefined);
