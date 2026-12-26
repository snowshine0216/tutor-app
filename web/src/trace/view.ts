// Pure helpers for the 调用记录 (trace) page.
import type { TraceStatus } from '../api';
import { PURPOSE_ZH } from '../costs/view';

const LABELS: Record<string, string> = { ...PURPOSE_ZH, replay: '重放' };
const FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/;

export const purposeLabel = (p: string): string => LABELS[p] ?? p;

export const prettyReply = (text: string): string => {
  const body = text.trim().replace(FENCE, '$1');
  try { return JSON.stringify(JSON.parse(body), null, 2); } catch { return text; }
};

const n = (x: number) => x.toLocaleString('en-US');
export const tokensText = (r: { inputTokens: number; outputTokens: number; reasoningTokens: number }): string =>
  `${n(r.inputTokens)} → ${n(r.outputTokens)}${r.reasoningTokens ? `（思考 ${n(r.reasoningTokens)}）` : ''}`;

const pad = (x: number) => String(x).padStart(2, '0');
export const traceTime = (ts: number): string => {
  const d = new Date(ts);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export const traceErrorText = (code: string | null): string => {
  if (!code) return '';
  if (code === 'timeout') return 'Phoenix 响应超时';
  if (code === 'network') return '连接不上 Phoenix';
  if (code === 'not_stored') return 'Phoenix 暂未写入完成';
  if (code === 'http_401' || code === 'http_403') return 'Phoenix 密钥无效';
  if (/^http_5\d\d$/.test(code)) return 'Phoenix 暂时不可用';
  return '暂时连接不上 Phoenix';
};

const skippedNote = (skipped: number) => (skipped > 0 ? `，已跳过 ${skipped} 条异常记录` : '');
const errNote = (code: string | null) => (code ? `（${traceErrorText(code)}，稍后会自动重试）` : '');

export const exportStatusText = (s: TraceStatus | null): string => {
  if (!s) return '';
  if (!s.enabled && s.clearing) return 'Phoenix 追踪已关闭，仍有 Phoenix 待清除 的记录。';
  if (!s.enabled) return 'Phoenix 追踪未开启。';
  if (s.clearing) return `Phoenix 待清除${errNote(s.lastError)}${skippedNote(s.skipped)}`;
  if (s.waiting > 0) return `${s.waiting} 条待发送${errNote(s.lastError)}${skippedNote(s.skipped)}`;
  return `已全部发送${skippedNote(s.skipped)}`;
};

export const shouldPollStatus = (s: TraceStatus | null, confirmed = true): boolean =>
  !confirmed || Boolean(s && s.enabled && (s.waiting > 0 || s.clearing));

/** Asked before a clear. The pictures of 学习情况 are kept apart from the call records (T127). */
export const CLEAR_QUESTION = '清除所有提示词、回复、对话文字和调用记录里的照片？费用记录和学习情况里的配图会保留。';

export const clearResultText = (r: { calls: number; photos: number }, s: TraceStatus | null, confirmed = true): string => {
  const base = `已清除 ${r.calls} 次调用的文字记录和 ${r.photos} 张照片（费用记录和学习情况里的配图保留）。`;
  if (!confirmed || !s) return `${base} Phoenix 待清除状态未确认，稍后会自动再查。`;
  if (s.clearing) return `${base} Phoenix 待清除${s.enabled ? '，恢复后会自动清除。' : '（当前追踪已关闭）。'}`;
  return s.enabled ? `${base} Phoenix 已清除。` : base;
};
