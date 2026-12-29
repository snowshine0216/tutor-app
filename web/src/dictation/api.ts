export type DictationReply = { heard: string; text: string; corrected: boolean };

export const ERROR_TEXT = {
  micDenied: '没有打开麦克风。可以打字，或者请家长在设置里允许。',
  nothingHeard: '没有听清，靠近一点再说一次。',
  unavailable: '语音转文字还没设置好，请家长看看。',
  failed: '没有听成功。可以再说一次，或者打字。',
} as const;

export const NOTICE_TEXT = {
  autoStopped: '已经说了 2 分钟，先写下来。',
  tooLong: '放不下了，请先删短一点。',
  missingTask: '这个任务不在了。',
  switchPrompt: '上一段话还没放好，先放好还是不要了？',
  openingMic: '正在打开麦克风…',
  insertFailed: '没能放进去，请再试一次。',
  inserting: '正在放进去…',
  copied: '已复制。',
  copyManual: '没能自动复制，请长按文字复制。',
} as const;

export class DictationHttpError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('Dictation failed');
  }
}

export const dictationErrorMessage = (err: unknown): string => {
  if (err instanceof DictationHttpError) {
    if (err.status === 422 || err.code === 'nothing_heard') return ERROR_TEXT.nothingHeard;
    if (err.status === 503 || err.code === 'provider_unavailable') return ERROR_TEXT.unavailable;
  }
  return ERROR_TEXT.failed;
};

export const postDictation = async (audio: string, signal: AbortSignal): Promise<DictationReply> => {
  const res = await fetch('/api/dictation', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ audio }),
    signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { code?: string } | null;
    throw new DictationHttpError(res.status, body?.code);
  }
  return res.json() as Promise<DictationReply>;
};
