import type { UnderstandReply, UnderstandTalkEvent } from '@tutor/shared';
import { call, post } from '../api';

export type UnderstandTarget = { id: string; n: number };

export const startUnderstandTalk = (target: UnderstandTarget, signal: AbortSignal) =>
  post<UnderstandReply>('/api/read/understand/start', target, signal);

export const sendUnderstandEvent = (target: UnderstandTarget, event: UnderstandTalkEvent, session?: string, signal?: AbortSignal) =>
  post<UnderstandReply>('/api/read/understand/event', { ...target, event, session }, signal);

export const leaveUnderstandTalk = (target: UnderstandTarget, session: string) => {
  void call('/api/read/understand/event', {
    method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ ...target, session, event: { type: 'stop' } }),
  }).catch(() => {});
};
