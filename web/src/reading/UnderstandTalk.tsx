import { useState } from 'react';
import type { UnderstandTalkEvent, UnderstandTurn } from '@tutor/shared';
import type { CheckMic } from '../check/check-mic';
import type { TalkMic } from '../voice/talk-mic';
import { TalkChat } from '../talk-chat/TalkChat';
import { PushToTalkButton } from '../voice/PushToTalkButton';
import { useUnderstandTalk } from './understand-talk-hook';
import type { UnderstandTarget } from './understand-api';

const Dots = ({ turn }: { turn: UnderstandTurn }) => (
  <div className="lv lv-dots talk-dots" aria-label={`第 ${turn.step} / ${turn.steps} 步`}>
    {Array.from({ length: turn.steps }, (_, i) => <i key={i} className={i + 1 === turn.step ? 'now' : i + 1 < turn.step ? 'r' : ''} />)}
  </div>
);

const Words = ({ turn }: { turn: UnderstandTurn }) => {
  if (!turn.words?.length) return null;
  const hideZh = turn.step === 2;
  return <ul className="understand-words">{turn.words.map((w) => <li key={w.word}>{hideZh ? w.word : `${w.word} ${w.meaning}`}</li>)}</ul>;
};

const Pieces = ({ turn, send, busy }: { turn: UnderstandTurn; send: (event: UnderstandTalkEvent) => void; busy: boolean }) => {
  if (turn.step !== 4 || !turn.pieces?.length) return null;
  return <div className="row">{turn.pieces.map((piece) =>
    <button key={piece} className="btn sm" disabled={busy} onClick={() => send({ type: 'tap', part: piece })}>{piece}</button>)}</div>;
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
  const restart = () => {
    if (talk.pushToTalk) {
      const fresh = onRenewTalkMic?.();
      talk.controller.current?.setTalkMic?.(fresh ?? talkMic);
    }
    talk.controller.current?.restart();
  };
  return <>
    {talk.retry && <button className="btn sm pri" onClick={restart}>再试一次</button>}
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
  return <>
    {turn && <Dots turn={turn} />}
    <TalkChat label="帮我读懂" messages={talk.messages} mic={talk.micMessage} ended={Boolean(turn?.ended)} busy={talk.busy}
      meaning={turn?.meaning} forgotten={turn?.forgotten} subject={subject}
      underNewest={turn ? <><Words turn={turn} /><Pieces turn={turn} send={send} busy={talk.busy} /></> : null}
      answer={turn && !turn.ended ? <UnderstandInputs talk={talk} turn={turn} talkMic={talkMic} send={send} sendTyped={send} /> : null}
      actions={<Actions talk={talk} talkMic={talkMic} onRenewTalkMic={onRenewTalkMic} send={send} />} />
  </>;
};
