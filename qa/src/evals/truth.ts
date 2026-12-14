// Pure: the ground truth of one synthetic grading case (qa/evals/grading/synthetic/<case>.truth.json) and its checks.
// `answer` is what she wrote (the reading the model must report); `mark` is the expected mark. Every math mark must
// agree with the calculator, so the generator cannot mislabel a case. Items fit lab/score.ts's TruthItem.
import { equationTrue, normCmp, toNum, truthOf, type Check } from '@tutor/shared';

export type Mark = 'right' | 'wrong' | 'blank';
/** `accepted`: the right answer in forms other than what she wrote (大小 = size, R48); `options`: the printed choices (R49). */
export type TruthItem = { n: number; part?: string; question: string; answer: string; mark: Mark; check?: Check; accepted?: string[]; options?: string[] };
export type Truth = {
  case: string; subject: 'math' | 'chinese' | 'english'; image: string; title: string;
  tags: string[]; skipped: number[]; items: TruthItem[]; note?: string;
  /** The sheet's printed knowledge boxes, verbatim (R49). */
  notes?: string[];
};

export const TAGS = ['addition', 'subtraction', 'fill-in', 'blank', 'compare', 'word-problem', 'cut-off', 'chinese-numeral',
  'pinyin', 'characters', 'misread-trap', 'rotated', 'noisy', 'bilingual', 'options', 'tick', 'char-boxes', 'matching'] as const;
const SUBJECTS = ['math', 'chinese', 'english'];
const MARKS = ['right', 'wrong', 'blank'];

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isPosInt = (x: unknown) => Number.isInteger(x) && (x as number) > 0;
const label = (it: Obj) => `item ${String(it.n)}${typeof it.part === 'string' ? ` ${it.part}` : ''}`;

/** The calculator's mark for her answer, or null when it cannot judge (no computable check). */
export const calculatorMark = (it: { answer: string; check?: Check }): Mark | null => {
  const c = it.check;
  if (it.answer.trim() === '') return c?.kind === 'equation' || truthOf(c) !== null ? 'blank' : null;
  if (c?.kind === 'equation') {
    const ok = equationTrue(it.answer);
    return ok === null ? null : ok ? 'right' : 'wrong';
  }
  const truth = truthOf(c);
  if (truth === null) return null;
  const got = c?.kind === 'compare' ? normCmp(it.answer) : toNum(it.answer);
  return got === truth ? 'right' : 'wrong';
};

const headerErrors = (t: Obj): string[] => [
  ...(typeof t.case === 'string' && /^s\d{2}-[a-z0-9-]+$/.test(t.case) ? [] : ['case must be like s01-name']),
  ...(typeof t.case === 'string' && t.image !== `${t.case}.png` ? [`image must be ${t.case}.png`] : []),
  ...(SUBJECTS.includes(t.subject as string) ? [] : ['subject must be math, chinese or english']),
  ...(typeof t.title === 'string' ? [] : ['title must be text']),
  ...(Array.isArray(t.tags) ? t.tags.filter((g) => !(TAGS as readonly unknown[]).includes(g)).map((g) => `unknown tag ${String(g)}`) : ['tags must be a list']),
  ...(Array.isArray(t.skipped) && t.skipped.every(isPosInt) ? [] : ['skipped must be a list of question numbers']),
];

const shapeErrors = (it: Obj): string[] => [
  ...(isPosInt(it.n) ? [] : [`${label(it)}: n must be a positive whole number`]),
  ...(typeof it.question === 'string' && typeof it.answer === 'string' ? [] : [`${label(it)}: question and answer must be text`]),
  ...(MARKS.includes(it.mark as string) ? [] : [`${label(it)}: mark must be right, wrong or blank`]),
];

const blankErrors = (it: TruthItem): string[] => {
  const empty = it.answer.trim() === '';
  if (empty && it.mark !== 'blank') return [`${label(it)}: an empty answer is marked blank`];
  return !empty && it.mark === 'blank' ? [`${label(it)}: only an empty answer is marked blank`] : [];
};

const calculatorErrors = (it: TruthItem): string[] => {
  if (!it.check) return [`${label(it)}: a math item needs a calculator check`];
  const mark = calculatorMark(it);
  if (mark === null) return [`${label(it)}: the calculator cannot compute its check`];
  return mark === it.mark ? [] : [`${label(it)}: marked ${it.mark}, but the calculator says ${mark}`];
};

const itemErrors = (subject: unknown) => (it: unknown): string[] => {
  if (!isObj(it)) return ['every item must be an object'];
  const shape = shapeErrors(it);
  if (shape.length) return shape;
  const item = it as TruthItem;
  const blank = blankErrors(item);
  return blank.length || subject !== 'math' ? blank : calculatorErrors(item);
};

const setErrors = (items: TruthItem[], skipped: unknown): string[] => {
  const keys = items.map((it) => `${it.n}|${it.part ?? ''}`);
  const twice = items.filter((it, i) => keys.indexOf(keys[i]) !== i).map((it) => `${label(it)} appears twice`);
  const graded = new Set(items.map((it) => it.n));
  const both = (Array.isArray(skipped) ? skipped : []).filter((n) => graded.has(n)).map((n) => `question ${String(n)} is both skipped and graded`);
  return [...twice, ...both];
};

/** Everything wrong with a parsed truth.json; empty means it is usable as ground truth. */
export const truthErrors = (x: unknown): string[] => {
  if (!isObj(x)) return ['truth must be an object'];
  const header = headerErrors(x);
  if (!Array.isArray(x.items) || x.items.length === 0) return [...header, 'items must be a non-empty list'];
  const items = x.items.flatMap(itemErrors(x.subject));
  return [...header, ...items, ...(items.length ? [] : setErrors(x.items as TruthItem[], x.skipped))];
};
