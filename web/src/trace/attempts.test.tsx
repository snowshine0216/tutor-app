import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TraceDetail } from '../api';
import { TraceDetailView } from './Detail';
import { attemptsText } from './attempts';

const baseTrace = (over: Partial<TraceDetail> = {}): TraceDetail => ({
  id: 1, ts: Date.UTC(2026, 11, 26, 1), kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash',
  effort: 'low', purpose: 'grade', ref: 'w1', inputTokens: 10, outputTokens: 5, reasoningTokens: 0,
  cost: 0.01, currency: 'CNY', latencyMs: 72_000, ok: true, error: '', hasPrompt: true, imageCount: 0,
  prompt: 'P', reply: 'R', images: [], ...over,
});

describe('attemptsText', () => {
  it('formats retried and failed attempts in short Chinese', { meta: { guards: ['R356.13'] } }, () => {
    expect(attemptsText([
      { ms: 60_000, outcome: 'timeout' },
      { ms: 12_000, outcome: 200 },
    ])).toBe('共请求 2 次：第 1 次 60 秒超时，第 2 次 12 秒成功');
    expect(attemptsText([
      { ms: 250, outcome: 'network' },
      { ms: 1500, outcome: 502 },
    ])).toBe('共请求 2 次：第 1 次不到 1 秒网络错误，第 2 次 2 秒 HTTP 502');
    expect(attemptsText([{ ms: 3000, outcome: 'aborted' }])).toBe('共请求 1 次：第 1 次 3 秒已取消');
  });

  it('returns null for older rows and a single successful attempt', { meta: { guards: ['R356.14'] } }, () => {
    expect(attemptsText(undefined)).toBeNull();
    expect(attemptsText([])).toBeNull();
    expect(attemptsText([{ ms: 8_000, outcome: 200 }])).toBeNull();
  });
});

describe('TraceDetailView call attempts', () => {
  it('shows retried attempts and inline host on the model row', { meta: { guards: ['R356.15'] } }, () => {
    const html = renderToStaticMarkup(
      <TraceDetailView
        t={baseTrace({
          host: 'dashscope.aliyuncs.com',
          attempts: [{ ms: 60_000, outcome: 'timeout' }, { ms: 12_000, outcome: 200 }],
        })}
        fx={7.1}
        onReplayed={() => {}}
      />,
    );
    expect(html).toContain('共请求 2 次：第 1 次 60 秒超时，第 2 次 12 秒成功');
    expect(html).toContain('dashscope.aliyuncs.com');
  });

  it('adds no extra row for older rows or one successful attempt', { meta: { guards: ['R356.16'] } }, () => {
    const legacy = renderToStaticMarkup(<TraceDetailView t={baseTrace()} fx={7.1} onReplayed={() => {}} />);
    const singleOk = renderToStaticMarkup(
      <TraceDetailView t={baseTrace({ attempts: [{ ms: 8_000, outcome: 200 }] })} fx={7.1} onReplayed={() => {}} />,
    );
    expect(legacy).not.toContain('<dt>请求</dt>');
    expect(legacy).not.toContain('共请求');
    expect(singleOk).not.toContain('<dt>请求</dt>');
    expect(singleOk).not.toContain('共请求');
  });
});
