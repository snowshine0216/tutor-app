// A photo the child gives on her own (before the tutor asks): graded at once and held until the tutor's
// check_homework call arrives, which is then answered without a second photo.
export type PhotoReply = { ok: true; sheet: object } | { ok: false; reason: string };
export type Held = { state: 'grading' } | { state: 'ready'; reply: PhotoReply } | { state: 'failed'; reason: string } | null;

export type PhotoStep =
  | { do: 'offer' } | { do: 'idle' } | { do: 'wait' }
  | { do: 'ask'; callId: string }
  | { do: 'answer'; callId: string; reply: PhotoReply };

export const photoNext = (callId: string | null, held: Held): PhotoStep => {
  if (!callId) return held?.state === 'grading' ? { do: 'idle' } : { do: 'offer' };
  if (held?.state === 'ready') return { do: 'answer', callId, reply: held.reply };
  if (held?.state === 'grading') return { do: 'wait' };
  return { do: 'ask', callId };
};

export const heldStatus = (held: Held): string => {
  if (!held) return '';
  if (held.state === 'grading') return '喵老师在看你的作业…';
  if (held.state === 'failed') return `没看清：${held.reason}。再拍一张试试？`;
  return '作业准备好啦 ✓ 跟喵老师说“帮我看看作业”吧！';
};
