import { describe, it, expect } from 'vitest';
import { clearResultText, exportStatusText, prettyReply, purposeLabel, shouldPollStatus, tokensText, traceErrorText, traceTime } from './view';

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
  it('formats Phoenix export status for off, all sent, waiting, skipped, pending clear and errors', () => {
    expect(exportStatusText({ enabled: false, waiting: 0, skipped: 0, clearing: false, lastError: null })).toContain('未开启');
    expect(exportStatusText({ enabled: false, waiting: 0, skipped: 0, clearing: true, lastError: null })).toContain('Phoenix 待清除');
    expect(exportStatusText({ enabled: true, waiting: 0, skipped: 0, clearing: false, lastError: null })).toContain('已全部发送');
    expect(exportStatusText({ enabled: true, waiting: 0, skipped: 2, clearing: false, lastError: null })).toContain('跳过 2 条');
    const down = exportStatusText({ enabled: true, waiting: 3, skipped: 1, clearing: false, lastError: 'network' });
    expect(down).toMatch(/3 条待发送.*连接不上 Phoenix.*跳过 1 条/);
    expect(exportStatusText({ enabled: true, waiting: 0, skipped: 0, clearing: true, lastError: 'http_503' })).toMatch(/Phoenix 待清除.*暂时不可用/);
    expect(traceErrorText('http_401')).toContain('密钥');
  });
  it('polls only while tracing is enabled and rows are waiting or clearing', () => {
    expect(shouldPollStatus({ enabled: false, waiting: 2, skipped: 0, clearing: true, lastError: null })).toBe(false);
    expect(shouldPollStatus({ enabled: true, waiting: 0, skipped: 0, clearing: false, lastError: null })).toBe(false);
    expect(shouldPollStatus({ enabled: true, waiting: 1, skipped: 0, clearing: false, lastError: null })).toBe(true);
    expect(shouldPollStatus({ enabled: true, waiting: 0, skipped: 0, clearing: true, lastError: null })).toBe(true);
  });
  it('reports Phoenix 已清除 only when clearing is false and a post-clear status confirmed it', () => {
    const r = { calls: 2, photos: 1 };
    const staleClear = { enabled: true, waiting: 0, skipped: 0, clearing: false, lastError: null };
    expect(clearResultText(r, staleClear, false)).toMatch(/已清除 2 次.*Phoenix 待清除状态未确认/);
    expect(clearResultText(r, staleClear, false)).not.toContain('Phoenix 已清除');
    expect(clearResultText(r, null, false)).toMatch(/Phoenix 待清除状态未确认/);
    const pending = clearResultText(r, { enabled: true, waiting: 0, skipped: 0, clearing: true, lastError: null }, true);
    expect(pending).toContain('Phoenix 待清除');
    expect(pending).not.toContain('Phoenix 已清除');
    expect(clearResultText(r, staleClear, true)).toContain('Phoenix 已清除');
  });
});
