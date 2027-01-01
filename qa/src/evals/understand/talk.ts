import type { KeyedLesson } from '../../../../backend/src/brain/reading';
import { itemOf, understandSessions } from '../../../../backend/src/understand/session';
import { safeWholeMeaning } from '../../../../backend/src/understand/turn';
import type { UnderstandEvent, UnderstandTurn } from '@tutor/shared';
import { childStepsFor, type ScriptedChildStep } from './scripted-child';
import type { TalkRecord, UnderstandCaseDef } from './types';

type Sessions = ReturnType<typeof understandSessions>;

const asTurn = (reply: Awaited<ReturnType<Sessions['start']>>): UnderstandTurn => {
  if (reply.kind !== 'turn') throw new Error(reply.message);
  return reply;
};

const spoken = (turn: UnderstandTurn) => turn.lines.map((l) => l.text).join(' ');
const eventText = (event: UnderstandEvent) =>
  event.type === 'child' ? event.text : event.type === 'dont_understand' ? '我不懂' : event.type === 'tap' ? event.part : event.type;

export const brokenTalk = (item: UnderstandCaseDef, error: string): TalkRecord => ({
  id: item.id, question: item.sentence, options: item.options, answer: item.answer, keywords: [], meaning: item.meaning, parts: [],
  lines: [], turns: [{ role: 'tutor', text: `(the talk stopped: ${error})` }], ended: false, childTurns: 0,
});

type WalkState = { lines: TalkRecord['lines']; turns: TalkRecord['turns']; last: UnderstandTurn; answered: number };

const walkSteps = async (sessions: Sessions, page: { lesson: KeyedLesson }, n: number, steps: readonly ScriptedChildStep[], start: UnderstandTurn): Promise<WalkState> => {
  const lines: TalkRecord['lines'] = [{ text: spoken(start), question: start.question, expectWholeMeaning: false }];
  const turns: TalkRecord['turns'] = [{ role: 'tutor', text: lines[0]!.text }];
  let last = start;
  let answered = 0;
  for (const step of steps) {
    const said = eventText(step.event);
    const reply = asTurn(await sessions.send(page, n, start.session, step.event));
    const text = spoken(reply);
    const failed = Boolean(reply.failed || !text.trim());
    if (!failed) answered += 1;
    lines.push({ text, question: reply.question, expectWholeMeaning: step.expectWholeMeaning, ...(failed ? { failed: true } : {}) });
    turns.push({ role: 'child', text: said }, { role: 'tutor', text });
    last = reply;
  }
  return { lines, turns, last, answered };
};

export const driveTalk = async (sessions: Sessions, lesson: KeyedLesson, n: number, item: UnderstandCaseDef): Promise<TalkRecord> => {
  const page = { lesson };
  const start = asTurn(await sessions.start(page, n));
  const steps = childStepsFor(item);
  const { lines, turns, last, answered } = await walkSteps(sessions, page, n, steps, start);
  const q = lesson.questions[n - 1]!;
  return {
    id: item.id, question: q.sentence, options: q.options, answer: q.answer || item.answer,
    keywords: q.keywords, meaning: safeWholeMeaning(itemOf(lesson, q)) ?? q.meaning, parts: q.parts ?? [],
    lines, turns, ended: last.ended, childTurns: answered,
  };
};
