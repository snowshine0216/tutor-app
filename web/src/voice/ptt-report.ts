// Diagnostic report for failed push-to-talk holds (T189). No text, no audio, fire-and-forget.
import { PTT_HINTS } from './ptt-state';
import type { TalkAudioState, TalkMicStatus } from './talk-mic';

type MicReportReason = 'no_sound' | 'opening' | 'denied' | 'failed';

type MicReportPayload = {
  reason: MicReportReason;
  holdMs: number;
  samples: number;
  audio: TalkAudioState;
};

const clampInt = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n)));

export const classifyEmptyHold = (
  status: TalkMicStatus,
  openedDuringHold: boolean,
): { reason: MicReportReason; hint: string } => {
  if (status === 'denied') return { reason: 'denied', hint: PTT_HINTS.MIC_DENIED };
  if (status === 'failed') return { reason: 'failed', hint: PTT_HINTS.NO_SOUND };
  if (openedDuringHold || status === 'opening') return { reason: 'opening', hint: PTT_HINTS.MIC_OPENING };
  return { reason: 'no_sound', hint: PTT_HINTS.NO_SOUND };
};

export const reportMicFailure = (payload: MicReportPayload, fetchFn: typeof fetch = fetch): void => {
  const body = {
    reason: payload.reason,
    holdMs: clampInt(payload.holdMs, 120_000),
    samples: clampInt(payload.samples, 2_000_000),
    audio: payload.audio,
  };
  try {
    void fetchFn('/api/talk/mic-report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  } catch { /* diagnostics never block the child */ }
};
