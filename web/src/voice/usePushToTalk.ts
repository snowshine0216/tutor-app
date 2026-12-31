// Hook backing <PushToTalkButton /> (T176, T189): React wrapper around createPttDriver.
import { useCallback, useEffect, useRef, useState } from 'react';
import { initialPttState, PTT_HINTS, type PttEvent, type PttState } from './ptt-state';
import { createPttDriver } from './ptt-driver';
import type { TalkMic } from './talk-mic';

type TranscribeOutcome = { ok: true; text: string } | { ok: false; hint: string };

export const transcribeTalk = async (
  audio: string, ref: string | undefined, signal: AbortSignal, fetchFn: typeof fetch = fetch,
): Promise<TranscribeOutcome> => {
  const payload = ref ? { audio, ref } : { audio };
  try {
    const res = await fetchFn('/api/talk/transcribe', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal,
    });
    if (res.status === 422) return { ok: false, hint: PTT_HINTS.NOTHING_HEARD };
    if (!res.ok) return { ok: false, hint: PTT_HINTS.SEND_ERROR };
    const text = ((await res.json()) as { text?: string }).text?.trim() ?? '';
    return text ? { ok: true, text } : { ok: false, hint: PTT_HINTS.NOTHING_HEARD };
  } catch (err) {
    if (signal.aborted) throw err;
    return { ok: false, hint: PTT_HINTS.SEND_ERROR };
  }
};

export type PushToTalkOptions = {
  refId?: string; disabled?: boolean; talkMic?: TalkMic;
  onStart?: () => void; onSendStart?: () => void; onSendAbort?: () => void;
  onText: (text: string) => void; onStatus?: (msg: string) => void; onBusyChange?: (busy: boolean) => void;
};

const usePttListeners = (driverRef: React.MutableRefObject<ReturnType<typeof createPttDriver> | null>) => {
  useEffect(() => {
    const onVis = () => { if (document.hidden) driverRef.current?.hide(); };
    const onHide = () => { driverRef.current?.pageHide(); };
    const onBlur = () => { driverRef.current?.blur(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('blur', onBlur);
      driverRef.current?.destroy();
    };
  }, [driverRef]);
};

export const usePushToTalk = (options: PushToTalkOptions) => {
  const [view, setView] = useState<PttState>(initialPttState);
  const [level, setLevel] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const driverRef = useRef<ReturnType<typeof createPttDriver> | null>(null);
  if (!driverRef.current) driverRef.current = createPttDriver(options, { setView, setLevel, setElapsed: setElapsedMs });
  driverRef.current.setOptions(options);
  const dispatch = useCallback((ev: PttEvent) => driverRef.current!.dispatch(ev), []);
  const busy = view.phase !== 'idle';
  useEffect(() => { options.onBusyChange?.(busy); }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  usePttListeners(driverRef);
  return { view, level, elapsedMs, dispatch };
};
