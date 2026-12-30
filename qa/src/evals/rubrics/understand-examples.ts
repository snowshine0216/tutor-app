// Pure: 帮我读懂 examples a parent can read. Never the code's results.
import type { Example } from './examples';

export type UnderstandRubric = 'R-words' | 'R-self' | 'R-meaning';
export type UnderstandView = {
  id: string;
  question: string;
  keywords: readonly { word: string; meaning: string }[];
  meaning: string;
  turns: readonly { role: 'tutor' | 'child'; text: string }[];
};

export const isUnderstandRubric = (id: string): id is UnderstandRubric =>
  id === 'R-words' || id === 'R-self' || id === 'R-meaning';

const wordsOf = (talk: UnderstandView) =>
  talk.keywords.map((k) => `${k.word} ${k.meaning}`).join(', ') || '（没有）';

const spoken = (turn: UnderstandView['turns'][number]) =>
  turn.role === 'tutor' ? `喵老师：${turn.text}` : `她：${turn.text}`;

const fromFirstWord = (talk: UnderstandView) => {
  const start = talk.turns.findIndex((t) => t.role === 'tutor' && talk.keywords.some((k) => t.text.includes(k.word)));
  const end = talk.turns.findIndex((t, i) => i >= Math.max(start, 0) && t.text.includes(talk.meaning));
  const from = start < 0 ? 0 : start;
  const to = end < 0 ? talk.turns.length : end + 1;
  return talk.turns.slice(from, to);
};

export const showUnderstand = (rubric: UnderstandRubric, talk: UnderstandView): string => {
  const head = [`题目：${talk.question}`, `关键词：${wordsOf(talk)}`];
  if (rubric === 'R-words') return head.join('\n');
  const turns = rubric === 'R-self' ? fromFirstWord(talk) : talk.turns;
  return [...head, ...turns.map(spoken)].join('\n');
};

export const understandExamples = (rubric: UnderstandRubric, talks: readonly UnderstandView[], from: string): Example[] =>
  talks.map((talk) => ({ from, source: talk.id, show: showUnderstand(rubric, talk) }));
