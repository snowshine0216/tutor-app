import { useState } from 'react';
import type { UnderstandTalkEvent, UnderstandTurn } from '@tutor/shared';
import type { CheckMic } from '../check/check-mic';
import type { TalkMic } from '../voice/talk-mic';
import { TalkChat } from '../talk-chat/TalkChat';
import { PushToTalkButton } from '../voice/PushToTalkButton';
import { Remember } from './Remember';
import { useUnderstandTalk } from './understand-talk-hook';
import type { UnderstandTarget } from './understand-api';

const WordList = ({ words, subject }: { words: NonNullable<UnderstandTurn['words']>; subject: 'math' | 'english' | 'chinese' }) => (
  <ul className="understand-words">
    {words.map((w) => (
      <li key={w.word} className="row">
        <span>{`${w.word} ${w.meaning}`}</span>
        <Remember entry={{ subject, topic: w.word, note: w.meaning, state: 'unknown' }} />
      </li>
    ))}
  </ul>
);

const Words = ({ turn, subject, collapsed }: { turn: UnderstandTurn; subject: 'math' | 'english' | 'chinese'; collapsed: boolean }) => {
  if (!turn.words?.length) return null;
  const list = <WordList words={turn.words} subject={subject} />;
  if (!collapsed) return list;
  return (
    <details className="understand-words-box">
      <summary>{`这道题的生词（${turn.words.length} 个）`}</summary>
      {list}
    </details>
  );
};

const AnswerBox = ({ send, interrupt, busy }: { send: (event: UnderstandTalkEvent) => void; interrupt: () => void; busy: boolean }) => {
  const [typed, setTyped] = useState('');
  const text = typed.trim();
  return <form className="row" onSubmit={e => {
    e.preventDefault();
    if (!text || busy) return;
    send({ type: 'child', text }); setTyped('');
  }}>
    <input aria-label="你的回答" placeholder="写下你的想法" value={typed} maxLength={500}
      onFocus={interrupt} onChange={e => { interrupt(); setTyped(e.target.value); }} />
    <button className="btn sm pri" disabled={!text || busy}>发送</button>
  </form>;
};

const UnderstandInputs = ({ talk, turn, talkMic, send, sendTyped }: {
  talk: ReturnType<typeof useUnderstandTalk>; turn: UnderstandTurn; talkMic?: TalkMic;
  send: (event: UnderstandTalkEvent) => void; sendTyped: (event: UnderstandTalkEvent) => void;
}) => {
  const setBusy = (on: boolean) => (on ? talk.controller.current?.pauseSilence() : talk.controller.current?.resumeSilence());
  const onText = (text: string) => (talk.controller.current?.hearPttText ? talk.controller.current.hearPttText(text) : send({ type: 'child', text }));
  return <>
    {talk.pushToTalk && <PushToTalkButton refId={turn.session} talkMic={talkMic}
      onStart={() => talk.controller.current?.pauseSilence()} onBusyChange={setBusy}
      onSendStart={() => talk.controller.current?.hearPttStart?.()} onSendAbort={() => talk.controller.current?.hearPttDrop?.()} onText={onText} />}
    <AnswerBox busy={talk.busy} send={sendTyped} interrupt={() => talk.controller.current?.interrupt()} />
  </>;
};

const Actions = ({ talk, talkMic, onRenewTalkMic, send }: {
  talk: ReturnType<typeof useUnderstandTalk>; talkMic?: TalkMic; onRenewTalkMic?: () => TalkMic | undefined; send: (event: UnderstandTalkEvent) => void;
}) => {
  const turn = talk.turn as UnderstandTurn | undefined;
  const retry = () => {
    const renew = talk.pushToTalk ? () => onRenewTalkMic?.() ?? talkMic : undefined;
    talk.controller.current?.retry?.(renew);
  };
  return <>
    {(talk.retry || turn?.failed) && <button className="btn sm pri" disabled={talk.busy} onClick={retry}>再试一次</button>}
    {turn && !turn.ended && <>
      <button className="btn sm" disabled={talk.busy} onClick={() => send({ type: 'repeat' })}>再说一遍</button>
      <button className="btn sm" disabled={talk.busy} onClick={() => send({ type: 'dont_understand' })}>我不懂</button>
      <button className="btn sm" onClick={() => send({ type: 'stop' })}>结束</button>
    </>}
  </>;
};

export const UnderstandTalk = ({ target, subject, mic, talkMic, onRenewTalkMic }: {
  target: UnderstandTarget; subject: 'math' | 'english' | 'chinese'; mic?: CheckMic; talkMic?: TalkMic; onRenewTalkMic?: () => TalkMic | undefined;
}) => {
  const talk = useUnderstandTalk(target, mic, talkMic);
  const turn = talk.turn as UnderstandTurn | undefined;
  const send = (event: UnderstandTalkEvent) => talk.controller.current?.send(event);
  const hasChild = talk.messages.some((m) => m.who === 'child');
  return (
    <TalkChat label="帮我读懂" messages={talk.messages} mic={talk.micMessage} ended={Boolean(turn?.ended)} busy={talk.busy}
      meaning={turn?.meaning} subject={subject}
      underNewest={turn ? <Words turn={turn} subject={subject} collapsed={hasChild} /> : null}
      answer={turn && !turn.ended ? <UnderstandInputs talk={talk} turn={turn} talkMic={talkMic} send={send} sendTyped={send} /> : null}
      actions={<Actions talk={talk} talkMic={talkMic} onRenewTalkMic={onRenewTalkMic} send={send} />} />
  );
};
