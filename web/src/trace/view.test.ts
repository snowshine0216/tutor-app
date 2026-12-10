import { describe, it, expect } from 'vitest';
import { prettyReply, purposeLabel, tokensText, traceTime } from './view';

describe('trace view helpers', () => {
  it('pretty-prints a JSON reply, and leaves other text as it is', () => {
    expect(prettyReply('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(prettyReply('```json\n{"a":1}\n```')).toBe('{\n  "a": 1\n}');
    expect(prettyReply('not json')).toBe('not json');
    expect(prettyReply('')).toBe('');
  });
  it('labels purposes in Chinese, including replay', () => {
    expect(purposeLabel('grade')).toBe('批改作业');
    expect(purposeLabel('replay')).toBe('重放');
    expect(purposeLabel('other')).toBe('other');
  });
  it('shows tokens as in → out, with reasoning when present', () => {
    expect(tokensText({ inputTokens: 1200, outputTokens: 340, reasoningTokens: 0 })).toBe('1,200 → 340');
    expect(tokensText({ inputTokens: 10, outputTokens: 5, reasoningTokens: 3 })).toBe('10 → 5（思考 3）');
  });
  it('local time as MM-DD HH:mm:ss', () => {
    expect(traceTime(new Date(2026, 11, 10, 9, 5, 7).getTime())).toBe('12-10 09:05:07');
  });
});
