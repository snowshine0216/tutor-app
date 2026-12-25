// Pure helper to read a moved question number from next_question tool results.
import type { ToolCall } from './seeduplex/events';
import type { ToolOutput } from './tools/runner';

export const nextFocusFrom = (calls: ToolCall[], out: ToolOutput[]): number | undefined => {
  const idx = calls.findIndex((c) => c.name === 'next_question');
  const res = idx >= 0 ? out[idx]?.output as { moved?: boolean; n?: number } | undefined : undefined;
  return res?.moved && typeof res.n === 'number' ? res.n : undefined;
};
