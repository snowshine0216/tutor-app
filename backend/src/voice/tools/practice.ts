// A practice set inside a voice session (pure). The voice model gets questions and hints, never answers:
// her spoken answer is judged by shared/verify (rightAnswer). Same rules as the Practice page: hint after the
// first miss, the answer after the second; saved once, right only on the first try.
import { rightAnswer, type AttemptInput, type PracticeItem } from '@tutor/shared';
import type { PracticeSet } from '../../brain/practice';
import { afterFixed, afterReveal, afterRight, afterWrong, READ_ENGLISH } from './turns';

export type PracticeState = { set: PracticeSet; tries: Readonly<Record<number, number>>; done: readonly number[] };

export const startPractice = (set: PracticeSet): PracticeState => ({ set, tries: {}, done: [] });

const question = (it: PracticeItem, set: PracticeSet) => (set.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en);
const hint = (it: PracticeItem, set: PracticeSet) => (set.subject === 'english' ? it.hint_en || it.hint_zh : it.hint_zh || it.hint_en) ?? '';

export const practiceForVoice = (set: PracticeSet) => ({
  subject: set.subject, skill: set.skill,
  items: set.items.map((it, i) => ({ id: i + 1, level: it.level, question: question(it, set), hint: hint(it, set), ...(it.choices.length ? { choices: it.choices } : {}) })),
  next: (set.subject === 'english' ? READ_ENGLISH : '') + '题目已经显示在屏幕上。从第 1 题开始，一次读一题，等她回答；每题结束后问她要不要做下一题，不要默默停下。她说出答案后调用 record_attempt(source=practice, id, answer)，按返回的结果说对错。'
    + '有 choices 的题，把选项也读出来；她说“第几个”时，就把“第几个”原样作为 answer。',
});

const attemptOf = (s: PracticeState, it: PracticeItem, answer: string, right: boolean): AttemptInput => ({
  ...(it.knowledgeId ? { knowledgeId: it.knowledgeId } : {}),
  source: 'practice', subject: s.set.subject, skill: it.topic || s.set.skill, question: question(it, s.set),
  student: answer, correct: it.answer, right, err: right ? '' : 'careless', level: it.level,
});

// "第二个" / "B" / "second" → that choice, unless what she said is itself one of the choices (review 2026-12-10).
const ORDINALS: ReadonlyArray<RegExp> = [/^(第)?(一|1)(个|项)?$|^a$|^first$/i, /^(第)?(二|2)(个|项)?$|^b$|^second$/i, /^(第)?(三|3)(个|项)?$|^c$|^third$/i];
export const resolveChoice = (answer: string, choices: readonly string[]): string => {
  const a = answer.trim().replace(/[。.！!]$/, '');
  if (!choices.length || choices.includes(a)) return answer;
  const k = ORDINALS.findIndex((re) => re.test(a));
  return k >= 0 && choices[k] !== undefined ? choices[k] : answer;
};

export const answerPractice = (s: PracticeState | undefined, id: number, answer: string) => {
  if (!s) return { state: s, verdict: { error: '还没有出练习题，先调用 make_practice' } };
  const it = s.set.items[id - 1];
  if (!it) return { state: s, verdict: { error: `没有第 ${id} 题` } };
  if (s.done.includes(id)) return { state: s, verdict: { id, done: true, next: '这题已经做完了，接着做下一题。' } };
  const tries = (s.tries[id] ?? 0) + 1;
  const ok = rightAnswer(it, resolveChoice(answer, it.choices));
  const finished = ok || tries >= 2;
  const state: PracticeState = { ...s, tries: { ...s.tries, [id]: tries }, done: finished ? [...s.done, id] : s.done };
  const attempt = finished ? attemptOf(s, it, answer, ok && tries === 1) : undefined;
  const turn = { options: it.choices.length > 0 };
  if (ok) return { state, attempt, verdict: { id, right: true, tries, next: tries > 1 ? afterFixed(s.set.subject, turn) : afterRight(s.set.subject) } };
  if (!finished) return { state, attempt, verdict: { id, right: false, tries, hint: hint(it, s.set), next: afterWrong(s.set.subject, turn) } };
  const choices = turn.options ? { choices: it.choices } : {};
  return { state, attempt, verdict: { id, right: false, tries, correct_answer: it.answer, ...choices, next: afterReveal(s.set.subject, turn) } };
};
