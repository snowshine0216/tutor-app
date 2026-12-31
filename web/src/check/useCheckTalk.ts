import { useEffect, useRef, useState } from 'react';
import type { CheckMic } from './check-mic';
import type { TalkMic } from '../voice/talk-mic';
import { useTutor } from '../tutor';
import { createCheckController, initialTalkView, type TalkCallbacks, type TalkTarget } from './check-controller';
import { initialTalkView as blankView, type TalkView } from './talk-controller';

export const listen = (talk: { visibility: () => void; leave: () => void; userAction?: (target?: EventTarget | null) => void }) => {
  const onAction = (ev: Event) => { if (ev.isTrusted) talk.userAction?.(ev.target); };
  const actionEvents = ['pointerup', 'touchend', 'click'] as const;
  document.addEventListener('visibilitychange', talk.visibility);
  window.addEventListener('pagehide', talk.leave);
  actionEvents.forEach((name) => document.addEventListener(name, onAction, { passive: true }));
  return () => {
    document.removeEventListener('visibilitychange', talk.visibility);
    window.removeEventListener('pagehide', talk.leave);
    actionEvents.forEach((name) => document.removeEventListener(name, onAction));
    talk.leave();
  };
};

type MountedTalk = {
  start: (mic?: CheckMic, keepTalkMic?: boolean) => void;
  leave: () => void; visibility: () => void;
  userAction?: (target?: EventTarget | null) => void;
  setTalkMic?: (mic?: TalkMic) => void;
};
type ControllerRef<T> = { current: T | null };

const mountTalk = <T extends MountedTalk>(controller: ControllerRef<T>, talk: T, mic?: CheckMic, talkMic?: TalkMic) => {
  controller.current = talk;
  talk.setTalkMic?.(talkMic);
  let cleanup: (() => void) | undefined;
  queueMicrotask(() => {
    if (controller.current !== talk) return;
    talk.start(mic, Boolean(talkMic));
    cleanup = listen(talk);
  });
  return () => {
    controller.current = null;
    if (cleanup) cleanup();
    else queueMicrotask(() => { if (!controller.current) { mic?.close(); talkMic?.retire(); } });
  };
};

type SessionRun = Parameters<typeof createCheckController>[1];

export const useTalkSession = <T extends MountedTalk>(create: (run: SessionRun) => T, key: string, preparing: string, mic?: CheckMic, talkMic?: TalkMic) => {
  const { say, stopSpeech, pushToTalk } = useTutor();
  const [view, setView] = useState<TalkView>(blankView(preparing));
  const latest = useRef({ say, stopSpeech, pushToTalk });
  latest.current = { say, stopSpeech, pushToTalk };
  const controller = useRef<T | null>(null);
  useEffect(() => {
    const talk = create({
      get pushToTalk() { return latest.current.pushToTalk; },
      update: patch => setView(v => ({ ...v, ...patch })),
      answer: () => undefined, written: () => undefined,
      say: (text, opts) => latest.current.say(text, opts), stopSpeech: () => latest.current.stopSpeech(),
    });
    return mountTalk(controller, talk, mic, talkMic);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!pushToTalk) talkMic?.close(); }, [pushToTalk, talkMic]);
  return { ...view, pushToTalk, controller };
};

export const useCheckTalk = (target: TalkTarget, callbacks: TalkCallbacks, mic?: CheckMic, talkMic?: TalkMic) => {
  const { say, stopSpeech, pushToTalk } = useTutor();
  const [view, setView] = useState(initialTalkView);
  const latest = useRef({ ...callbacks, say, stopSpeech, pushToTalk });
  latest.current = { ...callbacks, say, stopSpeech, pushToTalk };
  const controller = useRef<ReturnType<typeof createCheckController> | null>(null);
  useEffect(() => {
    const talk = createCheckController(target, {
      get pushToTalk() { return latest.current.pushToTalk; },
      update: patch => setView(v => ({ ...v, ...patch })),
      answer: answer => latest.current.answer(answer), written: reply => latest.current.written(reply),
      say: (text, opts) => latest.current.say(text, opts), stopSpeech: () => latest.current.stopSpeech(),
    });
    return mountTalk(controller, talk, mic, talkMic);
  }, [target.checkId, target.item]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!pushToTalk) talkMic?.close(); }, [pushToTalk, talkMic]);
  return { ...view, pushToTalk, controller };
};
