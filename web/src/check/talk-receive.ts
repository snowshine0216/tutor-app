import type { CheckTalkReply, CheckTurn } from '@tutor/shared';
import { thinkOff, tutorSaid, type TalkBubble } from './talk-messages';

type Show = (messages: TalkBubble[]) => void;
type Recv = {
  messages: TalkBubble[];
  session?: string;
  show: Show;
  update: (patch: { message?: string; micMessage?: string; turn?: CheckTurn; retry?: boolean }) => void;
  answer: (text: string) => void;
  written: (reply: Extract<CheckTalkReply, { kind: 'written' }>) => void;
  stop: () => void;
  bind: (session: string) => void;
  render: (result: CheckTurn) => void;
};

const finish = (io: Recv, result: CheckTalkReply) => {
  io.session = undefined;
  io.stop();
  io.update({ micMessage: '' });
  if (result.kind === 'turn') return io.render(result);
  if (result.kind === 'written') return io.written(result);
  if (result.kind === 'revealed') {
    io.answer(result.answer);
    io.show(tutorSaid(io.messages, '答案在题目下面。'));
    return io.update({ message: '答案在题目下面。', turn: undefined });
  }
  if (result.kind === 'preparing') return;
  io.show(tutorSaid(io.messages, result.message));
  io.update({ turn: undefined, message: result.message, retry: result.kind === 'expired' });
};

export const receiveTurn = (io: Recv) => (result: CheckTalkReply) => {
  io.update({ message: '' });
  if (result.kind === 'turn' && !result.ended) {
    io.session = result.session;
    io.bind(result.session);
    return io.render(result);
  }
  finish(io, result);
};

export const linesOf = (messages: TalkBubble[], lines: readonly { text: string }[]) =>
  lines.reduce((list, line) => tutorSaid(list, line.text), thinkOff(messages));
