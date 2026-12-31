import { useState } from 'react';
import type { CheckTalkEvent, CheckTurn } from '@tutor/shared';
import { useCheckTalk } from './useCheckTalk';
import type { CheckMic } from './check-mic';
import type { TalkMic } from '../voice/talk-mic';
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

const TalkInputs = ({ talk, talkMic, send, sendTyped }: {
  talk: ReturnType<typeof useCheckTalk>; talkMic?: TalkMic; send: (event: CheckTalkEvent) => void; sendTyped: (event: CheckTalkEvent) => void;
}) => {
  const { turn, busy, controller } = talk;
  if (!turn || turn.ended) return null;
  const setBusy = (on: boolean) => (on ? controller.current?.pauseSilence() : controller.current?.resumeSilence());
  const onText = (text: string) => (controller.current?.hearPttText ? controller.current.hearPttText(text) : send({ type: 'child', text }));
  return <>
    {talk.pushToTalk && <PushToTalkButton refId={turn.session} talkMic={talkMic}
      onStart={() => controller.current?.pauseSilence()} onBusyChange={setBusy}
      onSendStart={() => controller.current?.hearPttStart?.()} onSendAbort={() => controller.current?.hearPttDrop?.()} onText={onText} />}
    <AnswerBox busy={busy} send={sendTyped} interrupt={() => controller.current?.interrupt()} />
  </>;
};

const restartTalk = (talk: ReturnType<typeof useCheckTalk>, talkMic?: TalkMic, renew?: () => TalkMic | undefined) => {
  if (talk.pushToTalk) talk.controller.current?.setTalkMic?.(renew?.() ?? talkMic);
  talk.controller.current?.restart();
};

export const TalkPanel = ({ target, callbacks, mic, talkMic, onRenewTalkMic }: {
  target: Props[0]; callbacks: Props[1]; mic?: CheckMic; talkMic?: TalkMic; onRenewTalkMic?: () => TalkMic | undefined;
}) => {
  const talk = useCheckTalk(target, callbacks, mic, talkMic);
  const { turn, busy, controller } = talk;
  const send = (event: CheckTalkEvent) => controller.current?.send(event);
  const start = () => restartTalk(talk, talkMic, onRenewTalkMic);
  const question = turn?.question && !busy && !turn.lines.some(line => line.text.includes(turn.question)) ? turn.question : '';
  return <>
    {turn && <Dots turn={turn} />}
    <TalkChat label="和喵老师讲题" messages={talk.messages} mic={talk.micMessage} ended={Boolean(turn?.ended)} busy={busy}
      knowledge={turn?.knowledgePoint} underNewest={question ? <p className="q">{question}</p> : null}
      answer={turn && !turn.ended ? <TalkInputs talk={talk} talkMic={talkMic} send={send} sendTyped={send} /> : null}
      actions={<TalkActions {...talk} send={send} start={start} />} />
  </>;
};
