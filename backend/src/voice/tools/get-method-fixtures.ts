// Shared fixtures for get-method.test.ts and wrong-notes.test.ts (T128).
import type { AttemptInput, Entry, GradedItem } from '@tutor/shared';
import type { KeyedLesson } from '../../brain/reading';
import type { PracticeSet } from '../../brain/practice';
import { summarize } from '../../memory/summary';
import { makeTools, type ToolDeps } from './runner';
import type { NoteLookup } from './get-method';

export const makeEntry = (id: number, subject: Entry['subject'], topic: string, note: string, pitfalls = ''): Entry => ({
  id, subject, topic, state: 'learned', note, pitfalls, learnedOn: '2026-12-01', updated: 100,
});
export const make = makeEntry(1, 'math', '凑十法', '先凑成十再相加', '别忘剩下的');
export const clock = makeEntry(2, 'math', '认识钟表', '短针是时针');
export const extra = makeEntry(3, 'math', '移多补少', '先找多的部分');
export const beVerb = makeEntry(4, 'english', 'am is are', 'I am, he is');
export const bushi = makeEntry(5, 'chinese', '木字旁', '和树木有关');
export const ALL = [make, clock, extra, beVerb, bushi];

export const enLesson: KeyedLesson = {
  id: 'l-en', subject: 'english', points: [],
  questions: [
    { n: 1, label: '1', kind: 'choose', sentence: 'He ___ my brother.', meaning: '选动词', prompt: '选哪个？', keywords: [], options: ['a. am', 'b. is'], answer: 'b. is', check: { kind: 'none' }, answerSpec: { kind: 'choice', answer: 'b. is', options: ['a. am', 'b. is'] } },
    { n: 2, label: '2', kind: 'choose', sentence: 'She ___ my sister.', meaning: '选动词', prompt: '选哪个？', keywords: [], options: ['a. am', 'b. is'], answer: 'b. is', check: { kind: 'none' }, answerSpec: { kind: 'choice', answer: 'b. is', options: ['a. am', 'b. is'] } },
  ],
};
export const mathLesson: KeyedLesson = {
  id: 'l-math', subject: 'math', points: [],
  questions: [{ n: 1, label: '1', kind: 'other', sentence: '8 + 5 = ___', meaning: '算一算', prompt: '等于几？', keywords: [], options: [], answer: '13', check: { kind: 'arith', expr: '8+5' }, answerSpec: { kind: 'calc', answer: '13', check: { kind: 'arith', expr: '8+5' } } }],
};
const sheetItem = (question: string, opts: Partial<GradedItem> = {}): GradedItem => ({
  question, student_answer: '12', read_confidence: 0.9, correct_answer: '13', is_correct: false, check: { kind: 'arith', expr: '8+5' }, ...opts,
});
const pset: PracticeSet = {
  setId: 'p1', subject: 'math', skill: '加法', tip: null, model: 'm',
  items: [
    { level: 1, q_zh: '8+5=?', q_en: '', answer: '13', check: { kind: 'arith', expr: '8+5' }, choices: [], hint_zh: '先凑十' },
    { level: 2, q_zh: '9+4=?', q_en: '', answer: '13', check: { kind: 'arith', expr: '9+4' }, choices: [], hint_zh: '凑十法', knowledgeId: 1, topic: '凑十法' },
  ],
};
export const call = (name: string, args: Record<string, unknown> = {}, callId = `c-${name}`) => ({ callId, name, args });
export const defer = <T>() => {
  let resolve: (v: T) => void = () => {};
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

export const talkHarness = (notes?: NoteLookup, set: PracticeSet = pset, browserSheet?: object) => {
  const saved: AttemptInput[][] = []; const shown: object[] = []; const events: string[] = [];
  const deps: ToolDeps = {
    askBrowser: async () => browserSheet ?? { ok: true, sheet: { worksheetId: 'w1', subject: 'english', title: 'E', items: [sheetItem('He ___ here.', { student_answer: 'am', correct_answer: 'is', check: { kind: 'none' }, options: ['am', 'is'] })], skipped: [] } },
    practice: async () => set,
    learner: () => summarize([], new Date()),
    save: (list) => { events.push('save'); saved.push(list); },
    show: (m) => { events.push(`show:${(m as { view?: string }).view}`); shown.push(m); },
    explain: async (_s, items) => items.map(() => ({ explain_zh: 'T111 讲解' })),
    notes,
  };
  return { tools: makeTools(deps), saved, shown, events };
};
