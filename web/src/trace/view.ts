// Pure helpers for the 调用记录 (trace) page.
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
