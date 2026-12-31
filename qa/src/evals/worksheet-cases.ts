// Pure: the committed synthetic cases of the worksheet eval (I3, T69). They exercise what the parent can choose on
// 知识库 (several topics, count, difficulty, requirements, pitfalls, methods, prior mistakes, summary, hints, examples)
// and on 学习情况 (several selected mistakes). Topics and mistakes are made up: no child data.
import type { Entry, Subject } from '@tutor/shared';
import type { WorksheetOptions } from '../../../backend/src/brain/worksheet';
import type { Mistake } from '../../../backend/src/brain/prompts';

export type SheetCase =
  | { id: string; kind: 'worksheet'; entries: Entry[]; options: WorksheetOptions & { count: number }; mistakes: (Mistake & { knowledgeId?: number })[] }
  | { id: string; kind: 'selection'; subject: Subject; skill: string; mistakes: Mistake[] };

const entry = (id: number, subject: Subject, topic: string, note: string, pitfalls = ''): Entry =>
  ({ id, subject, topic, note, pitfalls, grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 0 });

const ALL_SECTIONS = { includeSummary: true, includeHints: true, includeExamples: true, usePitfalls: true, useMistakes: true, useMethods: true };

// The parent's real choice: all four English task types, on a sheet built from several topics (T144).
const FOUR_TYPES = '1. no more Chinese in the worksheet 2. Diversify the questions, to include 1) filling blanks - with or without options provided 2) dialogue - with or without options provided 3) Reading 4) spelling';

export const SHEET_CASES: readonly SheetCase[] = [
  {
    id: 'three-topics-progressive-12', kind: 'worksheet',
    entries: [
      entry(1, 'math', '20以内的进位加法', '凑十法：8 + 5，把 5 分成 2 和 3，8 + 2 = 10，10 + 3 = 13。', '忘记把拆出来的数加回去'),
      entry(2, 'math', '20以内的退位减法', '破十法：13 - 7，13 分成 10 和 3，10 - 7 = 3，3 + 3 = 6。', '个位不够减时直接倒着减'),
      entry(3, 'math', '移多补少', '先算多几个，再把多的分成两半，给一半。', '把多的全部给出去'),
    ],
    options: { subject: 'math', count: 12, difficulty: 'progressive', requirements: '数字都在20以内', ...ALL_SECTIONS },
    mistakes: [{ question: '7 + 6 =', student: '12', correct: '13', knowledgeId: 1 }],
  },
  {
    id: 'challenge-7', kind: 'worksheet',
    entries: [entry(2, 'math', '20以内的退位减法', '破十法：先从十里减，再加上个位。')],
    options: { subject: 'math', count: 7, difficulty: 'challenge', includeHints: true, useMethods: true },
    mistakes: [],
  },
  {
    id: 'english-basic-8', kind: 'worksheet',
    entries: [
      entry(4, 'english', 'My school – hoop, shelves, jungle gym, markers', 'What is this? It is a hoop. What are these? These are shelves.', 'this 和 these 分不清'),
      entry(5, 'english', 'Where are you from? I am from the U.S.A. / the U.K. / China / Canada', 'Where are you from? → I am from …; Where do you live? → I live in …'),
    ],
    options: { subject: 'english', count: 8, difficulty: 'basic', includeSummary: true, includeHints: true, usePitfalls: true, useMethods: true },
    mistakes: [],
  },
  {
    id: 'dashboard-two-mistakes', kind: 'selection', subject: 'math', skill: '选中错题综合练习',
    mistakes: [{ question: '7 + 6 =', student: '12', correct: '13' }, { question: '15 - 9 =', student: '7', correct: '6' }],
  },
  {
    id: 'english-custom-diverse-8', kind: 'worksheet',
    entries: [
      entry(6, 'english', 'Food – orange, bread, salad, dumplings', 'I like to eat bread and salad. What do you want to eat?', 'dumplings 拼写容易漏掉 u 或 s'),
      entry(7, 'english', 'My toys – robot, tricycle, car, plane, doll, truck, blocks', 'What is your favorite toy? It is a red car.', 'car 和 cat 容易混淆'),
    ],
    options: {
      subject: 'english',
      count: 8,
      difficulty: 'progressive',
      requirements: '1. no more Chinese in the worksheet 2. Diversify the questions, to include 1) filling blanks - with or without options provided 2) dialogue - without or without options provided 3) Reading 4) spelling',
      includeSummary: true,
      includeHints: true,
      usePitfalls: true,
      useMethods: true,
    },
    mistakes: [],
  },
  // T144: the first replies of two production runs that lost the whole sheet because one topic had no fill-blank or no reading question.
  {
    id: 'english-types-across-3-topics-18', kind: 'worksheet',
    entries: [
      entry(8, 'english', 'Meals – breakfast, lunch, dinner', 'I eat breakfast in the morning. I eat lunch at noon.'),
      entry(9, 'english', 'People – cheerful, brave, mean, kind, smart, funny, rude, polite, tall, short', ''),
      entry(10, 'english', 'My body – ice-pack, bandage', 'My foot hurts. Do you need an ice-pack?'),
    ],
    options: { subject: 'english', count: 18, difficulty: 'progressive', requirements: FOUR_TYPES, usePitfalls: true, useMethods: true },
    mistakes: [],
  },
  {
    id: 'english-types-across-2-topics-10', kind: 'worksheet',
    entries: [
      entry(8, 'english', 'Meals – breakfast, lunch, dinner', 'I eat breakfast in the morning. I eat lunch at noon.'),
      entry(11, 'english', 'Where do you live now?', 'Where do you live? I live in China.'),
    ],
    options: { subject: 'english', count: 10, difficulty: 'progressive', requirements: FOUR_TYPES, usePitfalls: true, useMethods: true },
    mistakes: [],
  },
];

// Calls per case, as makeWorksheet splits it: batches of six per topic, each doubled for the app's single retry.
const shareOf = (count: number, topics: number, i: number) => Math.floor(count / topics) + Number(i < count % topics);
export const callsOf = (c: SheetCase): number => 2 * (c.kind === 'selection' ? 1
  : c.entries.reduce((n, _e, i) => n + Math.ceil(shareOf(c.options.count, c.entries.length, i) / 6), 0));
