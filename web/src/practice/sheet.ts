// Pure model of the printable A4 practice sheet: title band, tip box, A/B sections, answer key.
import type { PracticeItem, Tip } from '@tutor/shared';
import { dayKey } from '../costs/view';
import { qSub, qText, type Lang, type Subject } from './view';

// null marks an answer box （　　） inside the question text.
export type Boxed = { parts: Array<string | null>; trailing: boolean };
export type SheetQuestion = Boxed & { n: number; topic?: string; sub: string; choices: string[]; word: boolean };
export type Section = { key: 'A' | 'B'; title: string; questions: SheetQuestion[] };
export type Sheet = {
  intro?: Array<{ title: string; body: string }>;
  title: string; name: string; date: string; tip: Tip | null;
  sections: Section[]; answers: Array<{ n: number; answer: string }>;
};

const BLANK = /□|（\s*）|\(\s*\)|_{2,}|(?<==\s*)[?？]/;
const HARD_FROM = 4; // levels 4-6 go to "挑战一下"
const WORD_MIN = 10; // a maths question this long with no blank is a word problem: 列式 + 答

export const boxify = (text: string): Boxed => {
  const pieces = text.split(BLANK);
  if (pieces.length === 1) return { parts: [text], trailing: true };
  return { parts: pieces.flatMap((p, i) => (i === 0 ? [p] : [null, p])), trailing: false };
};

const toQuestion = (it: PracticeItem, n: number, subject: Subject, lang: Lang): SheetQuestion => {
  const text = qText(it, subject, lang);
  const boxed = boxify(text);
  const open = boxed.trailing && !it.choices.length;
  const word = open && subject === 'math' && text.length > WORD_MIN;
  return { ...boxed, trailing: open && !word, word, n, topic: it.topic, sub: qSub(it, subject, lang), choices: it.choices };
};

const sectionsOf = (qs: ReadonlyArray<{ q: SheetQuestion; level: number }>): Section[] => {
  const easy = qs.filter((x) => x.level < HARD_FROM).map((x) => x.q);
  const hard = qs.filter((x) => x.level >= HARD_FROM).map((x) => x.q);
  if (!easy.length || !hard.length) return [{ key: 'A', title: '练一练', questions: [...easy, ...hard] }];
  return [{ key: 'A', title: '基础练习', questions: easy }, { key: 'B', title: '挑战一下', questions: hard }];
};

export const buildSheet = (
  set: { subject: Subject; skill: string; items: readonly PracticeItem[]; tip?: Tip | null; intro?: Array<{ title: string; body: string }> },
  opts: { childName: string; date: Date; lang: Lang },
): Sheet => ({
  title: set.skill,
  intro: set.intro,
  name: opts.childName,
  date: dayKey(opts.date),
  tip: set.tip ?? null,
  sections: sectionsOf(set.items.map((it, i) => ({ q: toQuestion(it, i + 1, set.subject, opts.lang), level: it.level }))),
  answers: set.items.map((it, i) => ({ n: i + 1, answer: it.answer })),
});
