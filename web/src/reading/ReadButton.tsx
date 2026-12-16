import type { ReactNode } from 'react';
import { useTutor } from '../tutor';
import { ListenButton, listenState } from '../components/ListenButton';

export const ReadButton = ({ text, english = false, children }: { text: string; english?: boolean; children: ReactNode }) => {
  const tutor = useTutor();
  const key = `read:${english}:${text}`;
  return <ListenButton state={listenState(tutor.speech, key)} label={String(children)} loading="正在准备朗读…" playing="正在朗读…"
    onClick={() => tutor.say(text, { speak: true, lang: english ? 'en' : 'zh', key })} />;
};
