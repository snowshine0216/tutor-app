import { createContext, useContext, type ReactNode } from 'react';
import { useTutor } from '../tutor';
import { ListenButton, listenState } from '../components/ListenButton';
import { pickCompletion } from './auto-conversation';
import { tapListen } from './read-tap';

// Single audio owner: `stop` returns true when an active/connecting voice chat was stopped before a manual Read.
// `claim` consumes the 下一题 intent (reading.next.listen) and returns the completion that resumes listening.
type ReadOwner = { stop: () => boolean; claim: () => (() => void) | undefined };
export const ReadOwnerContext = createContext<ReadOwner | null>(null);

type Props = {
  text: string;
  english?: boolean;
  primary?: boolean;
  entry?: boolean; // the full read of a question: the first one after 下一题 may claim the intent
  onStart?: (interruptedChat: boolean) => void;
  completion?: () => (() => void) | undefined; // made at the tap, so it is bound to this playback's generation (review N5)
  children: ReactNode;
};

export const ReadButton = ({ text, english = false, primary = false, entry = false, onStart, completion, children }: Props) => {
  const tutor = useTutor();
  const owner = useContext(ReadOwnerContext);
  const key = `read:${english}:${text}`;
  return <ListenButton primary={primary} state={listenState(tutor.speech, key)} label={String(children)} loading="正在准备朗读…" playing="正在朗读…"
    onClick={() => {
      const claimed = entry ? owner?.claim() : undefined; // before stopping the chat: that stop is this Read's own
      const interrupted = owner?.stop() ?? false;
      onStart?.(interrupted);
      const done = pickCompletion(interrupted, claimed, completion?.());
      tapListen(tutor, text, {
        speak: true,
        lang: english ? 'en' : 'zh',
        key,
        ...(done ? { onComplete: done } : {}),
      });
    }} />;
};
