// The photo buttons during a chat. A graded photo is sent at once and starts a new conversation about it (F6, D45),
// so nothing is held for a later check_homework call any more.
export type PhotoReply = { ok: true; sheet: object } | { ok: false; reason: string };
export type Held = { state: 'grading' } | { state: 'failed'; reason: string } | null;

export type PhotoStep = { do: 'offer' } | { do: 'idle' } | { do: 'wait' } | { do: 'ask'; callId: string };

export const photoNext = (callId: string | null, held: Held): PhotoStep => {
  if (held?.state === 'grading') return callId ? { do: 'wait' } : { do: 'idle' };
  return callId ? { do: 'ask', callId } : { do: 'offer' };
};

export const heldStatus = (held: Held): string => {
  if (!held) return '';
  if (held.state === 'grading') return '喵老师在看你的作业…';
  return `没看清：${held.reason}。再拍一张试试？`;
};
