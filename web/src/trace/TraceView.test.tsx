import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TraceDetail } from '../api';
import { TraceDetailView } from './Detail';
import { TraceStatusBanner } from './StatusBar';

const baseTrace = (over: Partial<TraceDetail> = {}): TraceDetail => ({
  id: 1, ts: Date.UTC(2026, 11, 25, 1), kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash',
  effort: 'low', purpose: 'grade', ref: 'w1', inputTokens: 10, outputTokens: 5, reasoningTokens: 0,
  cost: 0.01, currency: 'CNY', latencyMs: 500, ok: true, error: '', hasPrompt: true, imageCount: 0,
  prompt: 'P', reply: 'R', images: [], ...over,
});

describe('TraceDetailView', () => {
  it('PAGE: renders voice turns as 她 / 猫老师 with no replay and no cleared-prompt wording', () => {
    const t = baseTrace({
      kind: 'voice', provider: 'doubao', model: 'seeduplex-1', purpose: 'voice', hasPrompt: false, prompt: '', reply: '',
      turns: [{ who: 'child', text: '这题怎么做？' }, { who: 'tutor', text: '先读题目吧。' }],
    });
    const html = renderToStaticMarkup(<TraceDetailView t={t} fx={7.1} onReplayed={() => {}} />);
    expect(html).toContain('她');
    expect(html).toContain('猫老师');
    expect(html).toContain('这题怎么做？');
    expect(html).toContain('先读题目吧。');
    expect(html).not.toContain('重放');
    expect(html).not.toContain('提示词已清除');
  });

  it('PAGE: offers no replay and no cleared-prompt wording for video rows', () => {
    const html = renderToStaticMarkup(<TraceDetailView t={baseTrace({ kind: 'video', purpose: 'video', hasPrompt: false, reply: '' })} fx={7.1} onReplayed={() => {}} />);
    expect(html).not.toContain('重放');
    expect(html).not.toContain('提示词已清除');
  });

  it('PAGE: shows cleared-prompt note only for cleared brain rows', () => {
    const html = renderToStaticMarkup(<TraceDetailView t={baseTrace({ hasPrompt: false, prompt: '' })} fx={7.1} onReplayed={() => {}} />);
    expect(html).toContain('提示词已清除，不能重放。');
  });
});

describe('TraceStatusBanner', () => {
  it('PAGE: displays sent, waiting, pending clear and skipped states in plain Chinese', () => {
    const sent = renderToStaticMarkup(<TraceStatusBanner status={{ enabled: true, waiting: 0, skipped: 0, clearing: false, lastError: null }} />);
    const pending = renderToStaticMarkup(<TraceStatusBanner status={{ enabled: true, waiting: 2, skipped: 1, clearing: true, lastError: 'network' }} />);
    expect(sent).toContain('已全部发送');
    expect(pending).toMatch(/Phoenix 待清除.*连接不上 Phoenix.*跳过 1 条/);
  });
});
