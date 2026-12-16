// Relay events describe what the child is waiting for, independently of captions.
export type Activity = 'listening' | 'hearing' | 'thinking' | 'speaking';
export const activityAfter = (current: Activity, event: { type: string; text?: unknown; final?: unknown; done?: unknown }): Activity => {
  if (event.type === 'speechStarted') return 'hearing';
  if (event.type === 'userText') return event.final ? (event.text ? 'thinking' : 'listening') : 'hearing';
  if (event.type === 'botText' && event.done) return current === 'speaking' ? 'speaking' : 'listening';
  if (event.type === 'botText' || event.type === 'tool') return 'thinking';
  if (event.type === 'ready' || event.type === 'reset') return 'listening';
  return current;
};
export const activityLabel = (activity: Activity) => ({ listening: '我在听，你说吧。', hearing: '正在听你说…', thinking: '正在想一想，请稍等…', speaking: '老师正在说话…' })[activity];
