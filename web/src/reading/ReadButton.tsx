import { createContext, useContext, type ReactNode } from 'react';
import { useTutor } from '../tutor';
import { ListenButton, listenState } from '../components/ListenButton';

// Single audio owner hook: returns true when an active/connecting voice chat was stopped before starting manual Read.
export const ReadOwnerContext = createContext<(() => boolean) | null>(null);

type Props = {
  text: string;
  english?: boolean;
  primary?: boolean;
  onStart?: (interruptedChat: boolean) => void;
  onComplete?: () => void;
  children: ReactNode;
};

export const ReadButton = ({ text, english = false, primary = false, onStart, onComplete, children }: Props) => {
  const tutor = useTutor();
  const beforeRead = useContext(ReadOwnerContext);
  const key = `read:${english}:${text}`;
  return <ListenButton primary={primary} state={listenState(tutor.speech, key)} label={String(children)} loading="正在准备朗读…" playing="正在朗读…"
    onClick={() => {
      const interrupted = beforeRead?.() ?? false;
      onStart?.(interrupted);
      tutor.say(text, {
        speak: true,
        lang: english ? 'en' : 'zh',
        key,
        ...(!interrupted && onComplete ? { onComplete } : {}),
      });
    }} />;
};
