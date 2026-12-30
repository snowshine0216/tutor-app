import type { UnderstandTalkEvent, UnderstandTurn } from '@tutor/shared';
import type { CheckMic } from '../check/check-mic';
import { Remember } from './Remember';
import { useUnderstandTalk } from './understand-talk-hook';
import type { UnderstandTarget } from './understand-api';
import { useState } from 'react';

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

const Forgotten = ({ turn, subject }: { turn: UnderstandTurn; subject: 'math' | 'english' | 'chinese' }) =>
  <>{(turn.forgotten ?? []).map((w) => <Remember key={w.word} entry={{ subject, topic: w.word, note: w.meaning, state: 'unknown' }} />)}</>;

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

const Actions = ({ talk, send }: { talk: ReturnType<typeof useUnderstandTalk>; send: (event: UnderstandTalkEvent) => void }) => {
  const turn = talk.turn as UnderstandTurn | undefined;
  return <div className="row">
    {talk.retry && <button className="btn sm pri" onClick={() => talk.controller.current?.restart()}>再试一次</button>}
    {turn && !turn.ended && <>
      <button className="btn sm" disabled={talk.busy} onClick={() => send({ type: 'repeat' })}>再说一遍</button>
      <button className="btn sm" disabled={talk.busy} onClick={() => send({ type: 'dont_understand' })}>我不懂</button>
      <button className="btn sm" onClick={() => send({ type: 'stop' })}>结束</button>
    </>}
  </div>;
};

export const UnderstandTalk = ({ target, subject, mic }: { target: UnderstandTarget; subject: 'math' | 'english' | 'chinese'; mic?: CheckMic }) => {
  const talk = useUnderstandTalk(target, mic);
  const turn = talk.turn as UnderstandTurn | undefined;
  const send = (event: UnderstandTalkEvent) => talk.controller.current?.send(event);
  return <section className="check-talk" aria-label="帮我读懂">
    {turn && <Dots turn={turn} />}
    {turn && <Words turn={turn} />}
    <div className="ex" role="status">{talk.message || (talk.busy ? '喵老师在想…' : turn?.lines.map(line => line.text).join(' ') || turn?.question)}</div>
    {talk.micMessage && <p className="note" aria-live="polite">{talk.micMessage}</p>}
    {turn && <Pieces turn={turn} send={send} busy={talk.busy} />}
    {turn?.meaning && <p className="understand-meaning">{turn.meaning}</p>}
    {turn && <Forgotten turn={turn} subject={subject} />}
    {turn && !turn.ended && <AnswerBox busy={talk.busy} send={send} interrupt={() => talk.controller.current?.interrupt()} />}
    <Actions talk={talk} send={send} />
  </section>;
};
