import type { KeyedLesson } from '../../../../backend/src/brain/reading';
import { understandSessions } from '../../../../backend/src/understand/session';
import type { UnderstandTurn } from '@tutor/shared';
import { blankPhase, nextChildEvent } from './scripted-child';
import type { TalkRecord, UnderstandCaseDef } from './types';

type Sessions = ReturnType<typeof understandSessions>;
type Page = { lesson: KeyedLesson };
type Walk = { turn: UnderstandTurn; phase: ReturnType<typeof blankPhase>; childTurns: number; lines: TalkRecord['lines']; turns: TalkRecord['turns'] };

const asTurn = (reply: Awaited<ReturnType<Sessions['start']>>): UnderstandTurn => {
  if (reply.kind !== 'turn') throw new Error(reply.message);
  return reply;
};

const spoken = (turn: UnderstandTurn) => turn.lines.map((l) => l.text).join(' ');

const childText = (event: ReturnType<typeof nextChildEvent>['event']) =>
  event.type === 'child' ? event.text : event.type === 'tap' ? event.part : event.type;

const stepWalk = async (sessions: Sessions, page: Page, n: number, item: UnderstandCaseDef, walk: Walk): Promise<Walk> => {
  const next = nextChildEvent(item, walk.turn, walk.phase);
  const reply = asTurn(await sessions.send(page, n, walk.turn.session, next.event));
  const line = { text: spoken(reply), question: reply.question, ended: reply.ended };
  return {
    turn: reply, phase: next.phase,
    childTurns: next.event.type === 'silence' ? walk.childTurns : walk.childTurns + 1,
    lines: [...walk.lines, line],
    turns: [...walk.turns, { role: 'child', text: childText(next.event) }, { role: 'tutor', text: line.text }],
  };
};

const walkUntilEnd = async (sessions: Sessions, page: Page, n: number, item: UnderstandCaseDef, start: Walk): Promise<Walk> => {
  const step = async (walk: Walk, left: number): Promise<Walk> =>
    walk.turn.ended || left === 0 ? walk : step(await stepWalk(sessions, page, n, item, walk), left - 1);
  return step(start, 30);
};

export const brokenTalk = (item: UnderstandCaseDef, error: string): TalkRecord => ({
  id: item.id, question: item.sentence, options: item.options, answer: item.answer, keywords: [], meaning: item.meaning, parts: [],
  lines: [], turns: [{ role: 'tutor', text: `(the talk stopped: ${error})` }], ended: false, childTurns: 0,
});

export const driveTalk = async (sessions: Sessions, lesson: KeyedLesson, n: number, item: UnderstandCaseDef): Promise<TalkRecord> => {
  const page = { lesson };
  const turn = asTurn(await sessions.start(page, n));
  const first = { text: spoken(turn), question: turn.question, ended: turn.ended };
  const walked = await walkUntilEnd(sessions, page, n, item, {
    turn, phase: blankPhase(), childTurns: 0, lines: [first], turns: [{ role: 'tutor', text: first.text }],
  });
  const q = lesson.questions[n - 1]!;
  return {
    id: item.id, question: q.sentence, options: q.options, answer: q.answer,
    keywords: q.keywords, meaning: q.meaning, parts: q.parts ?? [],
    lines: walked.lines, turns: walked.turns, ended: walked.turn.ended, childTurns: walked.childTurns,
  };
};
