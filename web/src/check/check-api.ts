import type { CheckTalkEvent, CheckTalkReply, ItemOccurrence } from '@tutor/shared';
import { call, post, type GradeResult, type Subject } from '../api';
import { timedSignal } from '../request-timeout';
import { PHOTO_CLIENT_MS } from '@tutor/shared';
import type { AttemptInput } from './view';

type Item = GradeResult['items'][number] & { matching?: true };
export type CheckResult = GradeResult & {
  checkId: string;
  items: Item[];
  attempts?: AttemptInput[];
  occurrences?: (ItemOccurrence | null)[];
};
type Wire = Omit<CheckResult, 'items'> & { items: (Omit<Item, 'correct_answer'> & { correct_answer?: string })[] };

const checkPost = async (path: string, body: unknown) => {
  const { signal, clear } = timedSignal(PHOTO_CLIENT_MS);
  try {
    const result = await post<Wire>(path, body, signal);
    return { ...result, items: result.items.map(it => ({ ...it, correct_answer: it.correct_answer ?? '' })) };
  } finally { clear(); }
};

export const readCheck = (body: { image: string; mime: string; subject: Subject }) => checkPost('/api/grade', { ...body, forCheck: true });
export const confirmCheck = (checkId: string, edits: Record<number, string>) => checkPost('/api/check/confirm', { checkId, edits });

type Target = { checkId: string; item: number };
export const startCheckTalk = (target: Target, signal: AbortSignal) => post<CheckTalkReply>('/api/check/talk/start', target, signal);
export const sendCheckEvent = (target: Target, event: CheckTalkEvent, session?: string, signal?: AbortSignal) =>
  post<CheckTalkReply>('/api/check/talk/event', { ...target, event, session }, signal);

export const leaveCheckTalk = (target: Target, session: string) => {
  void call('/api/check/talk/event', {
    method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ ...target, session, event: { type: 'stop' } }),
  }).catch(() => {});
};
