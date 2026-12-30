import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Cat } from '../components/Cat';
import { Remember } from '../reading/Remember';
import type { TalkBubble } from '../check/talk-messages';

type Word = { word: string; meaning: string };
type Props = {
  label: string; messages: readonly TalkBubble[]; mic?: string; ended: boolean; busy: boolean;
  answer?: ReactNode; actions?: ReactNode; underNewest?: ReactNode; meaning?: string;
  knowledge?: string; forgotten?: readonly Word[]; subject?: 'math' | 'english' | 'chinese';
};

const lastTutor = (messages: readonly TalkBubble[]) =>
  messages.reduce((at, item, i) => item.who === 'tutor' && !item.label ? i : at, -1);

const Bubble = ({ item, status, meaning }: { item: TalkBubble; status: boolean; meaning?: string }) => (
  <div className={item.who === 'tutor' ? 'talk-row talk-from-tutor' : 'talk-row talk-from-child'}>
    {item.who === 'tutor' ? <span className="talk-avatar"><Cat label="猫咪老师" /></span> : null}
    <p className={meaning && item.text.includes(meaning) ? 'talk-bubble understand-meaning' : 'talk-bubble'}
      role={status ? 'status' : undefined} aria-label={item.label}>{item.text}</p>
    {item.who === 'child' ? <span className="talk-me" aria-hidden="true">我</span> : null}
  </div>
);

const Forgotten = ({ words, subject }: { words: readonly Word[]; subject: Props['subject'] }) => (
  <div className="talk-forgotten">
    <p>这些词再记一记：</p>
    {words.map(w => <div className="row" key={w.word}>
      <span>{w.word} {w.meaning}</span>
      <Remember entry={{ subject: subject ?? 'english', topic: w.word, note: w.meaning, state: 'unknown' }} />
    </div>)}
  </div>
);

type ListProps = {
  list: RefObject<HTMLDivElement | null>; messages: readonly TalkBubble[]; newest: number; meaning?: string;
  underNewest?: ReactNode; showMeaning: boolean; ended: boolean; forgotten?: readonly Word[]; subject?: Props['subject'];
};

const ChatList = ({ list, messages, newest, meaning, underNewest, showMeaning, ended, forgotten, subject }: ListProps) => (
  <div className="talk-chat-list" ref={list}>
    {messages.map((item, i) => <div key={i}>
      <Bubble item={item} status={i === newest} meaning={meaning} />
      {i === newest ? underNewest : null}
    </div>)}
    {showMeaning ? <p className="understand-meaning">{meaning}</p> : null}
    {ended && forgotten?.length ? <Forgotten words={forgotten} subject={subject} /> : null}
  </div>
);

export const TalkChat = ({ label, messages, mic, ended, answer, actions, underNewest, meaning, knowledge, forgotten, subject }: Props) => {
  const list = useRef<HTMLDivElement>(null);
  const newest = lastTutor(messages);
  const newestText = newest >= 0 ? messages[newest].text : '';
  const showMeaning = Boolean(meaning && !newestText.includes(meaning));
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [messages, underNewest, forgotten, ended]);
  return <section className="check-talk talk-chat" aria-label={label}>
    <ChatList list={list} messages={messages} newest={newest} meaning={meaning} underNewest={underNewest}
      showMeaning={showMeaning} ended={ended} forgotten={forgotten} subject={subject} />
    {knowledge ? <p className="note">知识点 · {knowledge}</p> : null}
    {actions ? <div className="talk-actions">{actions}</div> : null}
    <div className="talk-bar"><span className="talk-mic">{mic}</span>{answer}</div>
  </section>;
};
