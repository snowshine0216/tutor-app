import { useEffect, useRef, useState } from 'react';
import type { CheckMic } from './check-mic';
import { useTutor } from '../tutor';
import { createCheckController, initialTalkView, type TalkCallbacks, type TalkTarget } from './check-controller';

const listen = (talk: ReturnType<typeof createCheckController>) => {
  document.addEventListener('visibilitychange', talk.visibility);
  document.addEventListener('pointerdown', talk.interrupt);
  window.addEventListener('pagehide', talk.leave);
  return () => {
    document.removeEventListener('visibilitychange', talk.visibility);
    document.removeEventListener('pointerdown', talk.interrupt);
    window.removeEventListener('pagehide', talk.leave);
    talk.leave();
  };
};

type ControllerRef = { current: ReturnType<typeof createCheckController> | null };

const mountTalk = (controller: ControllerRef, talk: ReturnType<typeof createCheckController>, mic?: CheckMic) => {
  controller.current = talk;
  let cleanup: (() => void) | undefined;
  queueMicrotask(() => {
    if (controller.current !== talk) return;
    talk.start(mic);
    cleanup = listen(talk);
  });
  return () => {
    controller.current = null;
    if (cleanup) cleanup();
    else queueMicrotask(() => { if (!controller.current) mic?.close(); });
  };
};

export const useCheckTalk = (target: TalkTarget, callbacks: TalkCallbacks, mic?: CheckMic) => {
  const { say, stopSpeech } = useTutor();
  const [view, setView] = useState(initialTalkView);
  const latest = useRef({ ...callbacks, say, stopSpeech });
  latest.current = { ...callbacks, say, stopSpeech };
  const controller = useRef<ReturnType<typeof createCheckController> | null>(null);
  useEffect(() => {
    const talk = createCheckController(target, {
      update: patch => setView(v => ({ ...v, ...patch })),
      answer: answer => latest.current.answer(answer), written: reply => latest.current.written(reply),
      say: (text, opts) => latest.current.say(text, opts), stopSpeech: () => latest.current.stopSpeech(),
    });
    return mountTalk(controller, talk, mic);
  }, [target.checkId, target.item]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...view, controller };
};
