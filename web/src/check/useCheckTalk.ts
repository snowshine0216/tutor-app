import { useEffect, useRef, useState } from 'react';
import type { CheckMic } from './check-mic';
import { useTutor } from '../tutor';
import { createCheckController, initialTalkView, type TalkCallbacks, type TalkTarget } from './check-controller';
import { initialTalkView as blankView, type TalkView } from './talk-controller';

export const listen = (talk: { visibility: () => void; leave: () => void }) => {
  document.addEventListener('visibilitychange', talk.visibility);
  window.addEventListener('pagehide', talk.leave);
  return () => {
    document.removeEventListener('visibilitychange', talk.visibility);
    window.removeEventListener('pagehide', talk.leave);
    talk.leave();
  };
};

type MountedTalk = { start: (mic?: CheckMic) => void; leave: () => void; visibility: () => void };
type ControllerRef<T> = { current: T | null };

const mountTalk = <T extends MountedTalk>(controller: ControllerRef<T>, talk: T, mic?: CheckMic) => {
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

type SessionRun = Parameters<typeof createCheckController>[1];

export const useTalkSession = <T extends MountedTalk>(create: (run: SessionRun) => T, key: string, preparing: string, mic?: CheckMic) => {
  const { say, stopSpeech, pushToTalk } = useTutor();
  const [view, setView] = useState<TalkView>(blankView(preparing));
  const latest = useRef({ say, stopSpeech, pushToTalk });
  latest.current = { say, stopSpeech, pushToTalk };
  const controller = useRef<T | null>(null);
  useEffect(() => {
    const talk = create({
      pushToTalk: latest.current.pushToTalk,
      update: patch => setView(v => ({ ...v, ...patch })),
      answer: () => undefined, written: () => undefined,
      say: (text, opts) => latest.current.say(text, opts), stopSpeech: () => latest.current.stopSpeech(),
    });
    return mountTalk(controller, talk, mic);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...view, pushToTalk, controller };
};

export const useCheckTalk = (target: TalkTarget, callbacks: TalkCallbacks, mic?: CheckMic) => {
  const { say, stopSpeech, pushToTalk } = useTutor();
  const [view, setView] = useState(initialTalkView);
  const latest = useRef({ ...callbacks, say, stopSpeech, pushToTalk });
  latest.current = { ...callbacks, say, stopSpeech, pushToTalk };
  const controller = useRef<ReturnType<typeof createCheckController> | null>(null);
  useEffect(() => {
    const talk = createCheckController(target, {
      pushToTalk: latest.current.pushToTalk,
      update: patch => setView(v => ({ ...v, ...patch })),
      answer: answer => latest.current.answer(answer), written: reply => latest.current.written(reply),
      say: (text, opts) => latest.current.say(text, opts), stopSpeech: () => latest.current.stopSpeech(),
    });
    return mountTalk(controller, talk, mic);
  }, [target.checkId, target.item]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...view, pushToTalk, controller };
};
