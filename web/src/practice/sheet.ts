// Pure model of the printable A4 practice sheet: title band, tip box, A/B sections, answer key.
import { hasChinese, type PracticeItem, type Tip } from '@tutor/shared';
import { dayKey } from '../costs/view';
import { qSub, qText, type Lang, type Subject } from './view';

// null marks an answer box （　　） inside the question text.
export type Boxed = { parts: Array<string | null>; trailing: boolean };
export type SheetQuestion = Boxed & { n: number; sub: string; choices: string[]; word: boolean; wideBlank?: boolean };
export type Section = { key: 'A' | 'B'; title: string; questions: SheetQuestion[] };
export type Sheet = {
  subject: Subject;
  intro?: Array<{ title: string; body: string }>;
  title: string; name: string; date: string; tip: Tip | null;
  sections: Section[]; answers: Array<{ n: number; answer: string }>;
};

const BLANK = /□|（\s*）|\(\s*\)|_{2,}|(?<=\s)_(?=\s|$)|(?<=[a-zA-Z])_(?=[a-zA-Z])|(?<==\s*)[?？]/;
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
  const wideBlank = subject === 'english' && !it.choices.length && it.answer.trim().length > 2;
  return {
    ...boxed,
    trailing: open && !word,
    word,
    n,
    sub: qSub(it, subject, lang),
    choices: it.choices,
    ...(wideBlank ? { wideBlank: true } : {}),
  };
};

const sectionsOf = (qs: ReadonlyArray<{ q: SheetQuestion; level: number }>, subject: Subject): Section[] => {
  const en = subject === 'english';
  const easy = qs.filter((x) => x.level < HARD_FROM).map((x) => x.q);
  const hard = qs.filter((x) => x.level >= HARD_FROM).map((x) => x.q);
  if (!easy.length || !hard.length) return [{ key: 'A', title: en ? 'Practice' : '练一练', questions: [...easy, ...hard] }];
  return [
    { key: 'A', title: en ? 'Warm-up' : '基础练习', questions: easy },
    { key: 'B', title: en ? 'Challenge' : '挑战一下', questions: hard },
  ];
};

const cleanEnglishTip = (tip: Tip | null | undefined, subject: Subject): Tip | null => {
  if (!tip) return null;
  if (subject !== 'english') return tip;
  if (hasChinese(tip.zh)) return null;
  return { zh: tip.zh, examples: tip.examples.filter((e) => !hasChinese(e)), mistake: hasChinese(tip.mistake) ? '' : tip.mistake };
};

const sheetTitle = (skill: string, subject: Subject): string =>
  (subject === 'english' && (skill === '知识库综合练习' || hasChinese(skill)) ? 'English Practice Worksheet' : skill);

const sheetIntro = (intro: Array<{ title: string; body: string }> | undefined, subject: Subject) => {
  if (!intro || subject !== 'english') return intro;
  return intro.filter((part) => !hasChinese(part.title) && !hasChinese(part.body));
};

export const buildSheet = (
  set: { subject: Subject; skill: string; items: readonly PracticeItem[]; tip?: Tip | null; intro?: Array<{ title: string; body: string }> },
  opts: { childName: string; date: Date; lang: Lang },
): Sheet => ({
  subject: set.subject,
  title: sheetTitle(set.skill, set.subject),
  intro: sheetIntro(set.intro, set.subject),
  name: set.subject === 'english' && hasChinese(opts.childName) ? '' : opts.childName,
  date: dayKey(opts.date),
  tip: cleanEnglishTip(set.tip, set.subject),
  sections: sectionsOf(set.items.map((it, i) => ({ q: toQuestion(it, i + 1, set.subject, opts.lang), level: it.level })), set.subject),
  answers: set.items.map((it, i) => ({ n: i + 1, answer: it.answer })),
});
