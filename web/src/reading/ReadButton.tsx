import type { ReactNode } from 'react';
import { useTutor } from '../tutor';
import { ListenButton, listenState } from '../components/ListenButton';
import { tapListen } from './read-tap';

type Props = {
  text: string;
  english?: boolean;
  primary?: boolean;
  children: ReactNode;
};

export const ReadButton = ({ text, english = false, primary = false, children }: Props) => {
  const tutor = useTutor();
  const key = `read:${english}:${text}`;
  return <ListenButton primary={primary} state={listenState(tutor.speech, key)} label={String(children)} loading="正在准备朗读…" playing="正在朗读…"
    onClick={() => tapListen(tutor, text, { speak: true, lang: english ? 'en' : 'zh', key })} />;
};
