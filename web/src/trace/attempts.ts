// Pure formatter for HTTP attempt summaries shown in the trace detail view (T142).
import type { CallAttempt, AttemptOutcome } from '../api';

const isOkStatus = (outcome: AttemptOutcome): boolean =>
  typeof outcome === 'number' && outcome >= 200 && outcome < 300;

const durationText = (ms: number): string =>
  ms >= 1000 ? `${Math.round(ms / 1000)} 秒` : '不到 1 秒';

const outcomeText = (outcome: AttemptOutcome): string => {
  if (isOkStatus(outcome)) return '成功';
  if (typeof outcome === 'number') return ` HTTP ${outcome}`;
  if (outcome === 'timeout') return '超时';
  if (outcome === 'network') return '网络错误';
  return '已取消';
};

const formatOne = (a: CallAttempt, index: number): string => {
  const gap = a.ms >= 1000 ? ' ' : '';
  return `第 ${index + 1} 次${gap}${durationText(a.ms)}${outcomeText(a.outcome)}`;
};

export const attemptsText = (attempts?: readonly CallAttempt[]): string | null => {
  if (!attempts || attempts.length === 0) return null;
  if (attempts.length === 1 && isOkStatus(attempts[0].outcome)) return null;
  return `共请求 ${attempts.length} 次：${attempts.map(formatOne).join('，')}`;
};
