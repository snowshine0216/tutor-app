// Pure practice flow (SPEC §4.2): instant check by shared/verify, hint after the 1st miss, answer after the 2nd.
import { answerKeyMatch, hasChinese, isHelpQuestion, rightAnswer, type PracticeItem, type Subject } from '@tutor/shared';

export type Lang = 'zh' | 'en';
export type { Subject } from '@tutor/shared';
export type PState = { i: number; tries: number; res: Array<boolean | undefined>; answered: boolean };
export type Outcome = 'right' | 'hint' | 'reveal' | 'blank' | 'help';

export const start = (): PState => ({ i: 0, tries: 0, res: [], answered: false });

const withRes = (res: PState['res'], i: number, v: boolean) =>
  Array.from({ length: Math.max(res.length, i + 1) }, (_, k) => (k === i ? v : res[k]));

export const judge = (s: PState, items: readonly PracticeItem[], value: string): { state: PState; outcome: Outcome } => {
  const it = items[s.i];
  if (!it || s.answered || !value.trim()) return { state: s, outcome: 'blank' };
  if (isHelpQuestion(value) && !it.choices.includes(value.trim()) && !answerKeyMatch(value, it.answer)) {
    return { state: s, outcome: 'help' };
  }
  if (rightAnswer(it, value)) {
    return { state: { ...s, res: withRes(s.res, s.i, s.res[s.i] === undefined), answered: true }, outcome: 'right' };
  }
  const tries = s.tries + 1;
  const res = withRes(s.res, s.i, false);
  return tries < 2
    ? { state: { ...s, tries, res }, outcome: 'hint' }
    : { state: { ...s, tries, res, answered: true }, outcome: 'reveal' };
};

export const next = (s: PState): PState => ({ ...s, i: s.i + 1, tries: 0, answered: false });
export const shouldSavePractice = (prev: PState, cur: PState): boolean => prev.tries === 0 && (cur.answered || cur.tries > 0);
export const isDone = (s: PState, items: readonly PracticeItem[]) => s.i >= items.length;
export const firstTryScore = (s: PState) => s.res.filter((x) => x === true).length;

const lessonEn = (subject: Subject, lang: Lang) => subject === 'english' || lang === 'en';
export const qText = (it: PracticeItem, subject: Subject, lang: Lang) =>
  lessonEn(subject, lang) ? it.q_en || it.q_zh : it.q_zh || it.q_en;
export const qSub = (_it: PracticeItem, _subject: Subject, _lang: Lang) => '';
export const hintOf = (it: PracticeItem, subject: Subject, lang: Lang) => {
  if (subject === 'english') return it.hint_en && !hasChinese(it.hint_en) ? it.hint_en : '';
  return lessonEn(subject, lang) ? it.hint_en || it.hint_zh || '' : it.hint_zh || it.hint_en || '';
};

const PRAISE = { zh: ['太棒了！', '答对啦，真厉害！', '完全正确！', '你真会动脑筋！'], en: ['Great job!', 'Correct, well done!', 'Perfect!', 'Super thinking!'] };
export const praise = (lang: Lang, r: number) => PRAISE[lang][Math.min(PRAISE[lang].length - 1, Math.floor(r * PRAISE[lang].length))];

export const practiceAttempt = (
  set: { subject: Subject; skill: string }, it: PracticeItem, value: string, s: PState, lang: Lang,
) => {
  const right = s.res[s.i] === true;
  return {
    ...(it.knowledgeId ? { knowledgeId: it.knowledgeId } : {}),
    source: 'practice' as const, subject: set.subject, skill: it.topic || set.skill, question: qText(it, set.subject, lang),
    student: value, correct: it.answer, right, err: right ? '' : 'careless', level: it.level,
  };
};
