import { useState } from 'react';
import type { CheckTalkEvent, CheckTurn } from '@tutor/shared';
import { useCheckTalk } from './useCheckTalk';
import type { CheckMic } from './check-mic';
import type { TalkView } from './check-controller';
import { TalkChat } from '../talk-chat/TalkChat';
import { PushToTalkButton } from '../voice/PushToTalkButton';

const Dots = ({ turn }: { turn: CheckTurn }) => (
  <div className="lv lv-dots talk-dots" aria-label={`第 ${turn.step + 1} / ${turn.steps} 步`}>
    {Array.from({ length: turn.steps }, (_, i) => <i key={i} className={i === turn.step ? 'now' : i < turn.step ? 'r' : ''} />)}
  </div>
);

const AnswerBox = ({ send, interrupt, busy }: { send: (event: CheckTalkEvent) => void; interrupt: () => void; busy: boolean }) => {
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

const TalkActions = ({ turn, busy, retry, send, start }: TalkView & { send: (event: CheckTalkEvent) => void; start: () => void }) => (
  <>
    {retry && <button className="btn sm pri" onClick={start}>再试一次</button>}
    {turn && !turn.ended && <>
      <button className="btn sm" disabled={busy} onClick={() => send({ type: 'repeat' })}>再说一遍</button>
      <button className="btn sm" disabled={busy} onClick={() => send({ type: 'dont_understand' })}>我不懂</button>
    </>}
    {turn?.ended && <button className="btn sm" onClick={start}>再讲一次</button>}
    {turn?.answer === undefined && <button className="btn sm" onClick={() => send({ type: 'reveal_answer', via: 'tap' })}>看答案</button>}
    {((turn && !turn.ended) || busy) && <button className="btn sm" onClick={() => send({ type: 'stop' })}>结束</button>}
  </>
);

type Props = Parameters<typeof useCheckTalk>;

const TalkInputs = ({ talk, epoch, send, sendTyped }: {
  talk: ReturnType<typeof useCheckTalk>; epoch: number; send: (event: CheckTalkEvent) => void; sendTyped: (event: CheckTalkEvent) => void;
}) => {
  const { turn, busy, controller } = talk;
  if (!turn || turn.ended) return null;
  const setBusy = (on: boolean) => (on ? controller.current?.pauseSilence() : controller.current?.resumeSilence());
  return <>
    {talk.pushToTalk && <PushToTalkButton key={`${turn.session}:${turn.step}:${epoch}`} refId={turn.session} disabled={busy}
      onStart={() => controller.current?.pauseSilence()} onBusyChange={setBusy} onText={text => send({ type: 'child', text })} />}
    <AnswerBox busy={busy} send={sendTyped} interrupt={() => controller.current?.interrupt()} />
  </>;
};

export const TalkPanel = ({ target, callbacks, mic }: { target: Props[0]; callbacks: Props[1]; mic?: CheckMic }) => {
  const [epoch, setEpoch] = useState(0);
  const talk = useCheckTalk(target, callbacks, mic);
  const { turn, busy, controller } = talk;
  const send = (event: CheckTalkEvent) => controller.current?.send(event);
  const sendUi = (event: CheckTalkEvent) => { setEpoch(e => e + 1); send(event); };
  const question = turn?.question && !busy && !turn.lines.some(line => line.text.includes(turn.question)) ? turn.question : '';
  return <>
    {turn && <Dots turn={turn} />}
    <TalkChat label="和喵老师讲题" messages={talk.messages} mic={talk.micMessage} ended={Boolean(turn?.ended)} busy={busy}
      knowledge={turn?.knowledgePoint} underNewest={question ? <p className="q">{question}</p> : null}
      answer={turn && !turn.ended ? <TalkInputs talk={talk} epoch={epoch} send={send} sendTyped={sendUi} /> : null}
      actions={<TalkActions {...talk} send={sendUi} start={() => controller.current?.restart()} />} />
  </>;
};
