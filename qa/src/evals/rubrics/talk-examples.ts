// Pure: teaching-talk examples a parent can read, picked from replayed talks.
import type { Example } from './examples';

export type TalkRubric = 'T-lead' | 'T-answer' | 'K-use';
export type TalkTurn = { role: 'tutor' | 'child'; text: string; event?: string };
export type TalkNote = { topic: string; state: string; note: string };
export type TalkView = {
  caseId: string; slot: number; question: string; student: string; correct: string;
  planned: boolean; noteFits: boolean; note?: TalkNote; turns: readonly TalkTurn[]; eventAt?: number;
};

const ASKED = new Set(['question', 'dont_understand']);
export const isTalkRubric = (id: string): id is TalkRubric => id === 'T-lead' || id === 'T-answer' || id === 'K-use';

const plain = (text: string) => text.replace(/⟦([^⟦⟧]*)⟧/g, '$1').replace(/[⟦⟧]/g, '');
const asked = (talk: TalkView): TalkView[] => talk.turns.flatMap((turn, i) =>
  turn.role === 'child' && ASKED.has(turn.event ?? '') ? [{ ...talk, eventAt: i }] : []);

const eligible = (rubric: TalkRubric, talks: readonly TalkView[]): TalkView[] => rubric === 'T-answer'
  ? talks.flatMap(asked)
  : talks.filter((t) => t.planned && (rubric !== 'K-use' || Boolean(t.noteFits && t.note)));

const byQuestion = (talks: readonly TalkView[]): TalkView[] => {
  const ids = [...new Set(talks.map((t) => t.caseId))];
  const of = (id: string) => talks.filter((t) => t.caseId === id).sort((a, b) => a.slot - b.slot);
  return [...ids.flatMap((id) => of(id).slice(0, 1)), ...ids.flatMap((id) => of(id).slice(1))];
};

export const pickTalks = (rubric: TalkRubric, talks: readonly TalkView[], count: number): TalkView[] => {
  const pool = eligible(rubric, talks);
  return (rubric === 'T-answer' ? pool : byQuestion(pool)).slice(0, count);
};

const header = (talk: TalkView) => [
  `题目：${talk.question}`, `她写的：${talk.student || '（空白）'}`, `正确答案：${talk.correct}`,
];
const spoken = (turn: TalkTurn) => (turn.role === 'tutor' ? `喵老师：${turn.text}` : `她：${plain(turn.text)}`);
const around = (talk: TalkView) => {
  const at = talk.eventAt ?? 0;
  return talk.turns.slice(Math.max(0, at - 1), at + 2);
};

export const showTalk = (rubric: TalkRubric, talk: TalkView): string => {
  const note = rubric === 'K-use' && talk.note
    ? [`学习记录：${talk.note.topic}，${talk.note.state}，${talk.note.note}`] : [];
  const turns = rubric === 'T-answer' ? around(talk) : talk.turns;
  return [...header(talk), ...note, ...turns.map(spoken)].join('\n');
};

const sourceOf = (talk: TalkView) => talk.eventAt === undefined
  ? `${talk.caseId}#${talk.slot}` : `${talk.caseId}#${talk.slot}@${talk.eventAt}`;

export const talkExamples = (rubric: TalkRubric, talks: readonly TalkView[], from: string, count: number): Example[] =>
  pickTalks(rubric, talks, count).map((talk) => ({ from, source: sourceOf(talk), show: showTalk(rubric, talk) }));
