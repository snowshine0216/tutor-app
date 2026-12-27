import { assessReadingAnswer, optionIndex, type KeyedReading, type ReadingVerdict } from '@tutor/shared';
import type { KeyedLesson, KeyedQuestion } from './reading';
import { ENGLISH_RULE } from './reading-prompt';
import { needsHelp } from './reading-intent';
import { isMethodQuestion } from './note-intent';

// The question she is on (D67); an unknown number falls back to the first. A notes-only page (T143) has none.
export const findQuestion = (l: KeyedLesson, n?: number): KeyedQuestion | undefined => l.questions.find((q) => q.n === n) ?? l.questions[0];
// For code that only runs on a page with questions: the entry points check findQuestion or kitFor first.
export const questionAt = (l: KeyedLesson, n?: number): KeyedQuestion => l.questions.find((q) => q.n === n) ?? l.questions[0];

// A method question is never an answer, even when the checker asks to confirm or retry.
export const assessReadingTurn = (item: KeyedReading, words: string) => {
  const printedOption = optionIndex(words, item.options) >= 0;
  if (!printedOption && needsHelp(words)) return { kind: 'none' as const };
  const result = assessReadingAnswer(item, words);
  if (printedOption || !isMethodQuestion(words)) return result;
  if (result.kind === 'confirm' || result.kind === 'retry') return { kind: 'none' as const };
  if (result.kind === 'verdict' && !result.verdict.right) return { kind: 'none' as const };
  return result;
};

/** How to explain an answer code has checked (text follow-up and the voice tool check_answer). */
export const verdictRule = (v: ReadingVerdict, options: readonly string[], english: boolean, hasNext = true): string => {
  const lang = english ? ENGLISH_RULE : '一次只讲一个点，最多连续说两句短句，然后停下来问她听懂了吗。';
  if (v.right) {
    const rightLang = english
      ? '这是英语题：用简单的英语讲（最多两句短句），不要再问 “Do you understand?”；她说听不懂时再用中文。'
      : '最多说两句短句，不要再问她听懂了吗。';
    const closing = hasNext
      ? '再问她要不要做下一题（英语题问 “Shall we do the next one?”）'
      : '并告诉她这页做完啦，不要再问要不要做下一题';
    return `她答对了（“${v.answer}”）。用一句简短的话具体夸她并说明为什么“${v.correct}”是对的，${closing}。总共不超过两句。${rightLang}`;
  }
  const every = options.length ? `再把每个选项（${options.join(' / ')}）留到她回应懂了之后按纸上顺序逐个讲，每次只讲一个选项。` : '';
  return `她的答案“${v.answer}”不对，正确答案是“${v.correct}”。这一轮最多说两句短句：先用一句短话说为什么“${v.answer}”不对（或“${v.correct}”为什么对），第二句停下来问她懂了吗（英语问 “Do you understand?”），绝对不要一口气讲完所有选项。${every}${lang}`;
};

export const optionRow = (question: string, options: readonly string[]) => {
  const row = question.match(/右(?:边|侧|栏).*?第([一二三四五六七八九十]|\d+)个?选项/);
  if (!row || !/原文|怎么读|是什么|写的什么/.test(question) || /意思|解释|为什么|从下/.test(question)) return null;
  const option = options[(Number(row[1]) || '一二三四五六七八九十'.indexOf(row[1]) + 1) - 1];
  return { reply: option ? `${option}。你想先读哪个词？` : '我没看到这个选项，可以告诉我它的字母吗？' };
};
