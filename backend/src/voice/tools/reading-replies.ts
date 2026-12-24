// Reply formatters for 拍照读题 voice turns (moved out of reading.ts to keep it small).
import { extractMeaningWord, extractPronounceWord, type ReadingVerdict, type Subject } from '@tutor/shared';
import type { KeyedLesson, KeyedQuestion } from '../../brain/reading';
import { WORD_GLOSSARY } from './reading-glossary';

const GENERAL_MEANING = /什么意思|啥意思|意思呀|这题(?:是?什么|的)意思|what does (?:it|this|the question) mean/i;

export const spokenNextLine = (q: KeyedQuestion, subject: Subject): string => {
  if (subject === 'math' && /[a-z]{2,}/i.test(q.sentence)) return q.meaning;
  const body = q.options.length ? `${q.sentence} ${q.options.join('. ')}` : q.sentence;
  const label = q.label ?? String(q.n);
  return subject === 'english' ? `Question ${label}. ${body}` : `第 ${label} 题。${body}`;
};

const mathDirectReply = (right: boolean, hasNext: boolean): string => {
  if (right) return hasNext ? '答对啦！要做下一题吗？' : '答对啦！这页的题都做完啦！';
  return '这次还不对，再试一次好吗？';
};

const englishDirectReply = (q: KeyedQuestion, v: ReadingVerdict, hasNext: boolean): string => {
  if (v.right) {
    return hasNext
      ? `Great job, "${v.correct}" is right! Shall we do the next one?`
      : `Great job, "${v.correct}" is right! You finished all the questions!`;
  }
  const tail = q.options.length > 0 ? ' Do you understand?' : (hasNext ? ' Shall we do the next one?' : '');
  return `Not quite, "${v.answer}" doesn't fit here—the right answer is "${v.correct}".${tail}`;
};

const zhDirectReply = (q: KeyedQuestion, v: ReadingVerdict, hasNext: boolean): string => {
  if (v.right) {
    return hasNext ? `答对啦，“${v.correct}”是对的！要做下一题吗？` : `答对啦，“${v.correct}”是对的！这页的题都做完啦！`;
  }
  const tail = q.options.length > 0 ? '明白了吗？' : (hasNext ? '要做下一题吗？' : '');
  return `“${v.answer}”还不太对，正确答案是“${v.correct}”。${tail}`;
};

export const conciseDirectReply = (
  lesson: KeyedLesson,
  q: KeyedQuestion,
  verdict: ReadingVerdict,
  hasNext: boolean,
): string => {
  if (lesson.subject === 'math') return mathDirectReply(verdict.right, hasNext);
  if (lesson.subject === 'english') return englishDirectReply(q, verdict, hasNext);
  return zhDirectReply(q, verdict, hasNext);
};

export const shortPraise = (lesson: KeyedLesson, verdict: ReadingVerdict): string => {
  if (lesson.subject === 'english') {
    return verdict.right
      ? `Great job, "${verdict.correct}" is right!`
      : `Not quite—the right answer is "${verdict.correct}".`;
  }
  return verdict.right
    ? `答对啦，“${verdict.correct}”是对的！`
    : `这题正确答案是“${verdict.correct}”。`;
};

export const meaningGuide = (q: KeyedQuestion, text: string): string | undefined => {
  const pronounce = extractPronounceWord(text);
  if (pronounce) {
    const spelled = pronounce.replace(/[^a-zA-Z]/g, '').split('').join('-');
    return `慢慢跟我读：${pronounce}，${spelled}，${pronounce}。你跟着读一遍好吗？`;
  }
  const word = extractMeaningWord(text);
  if (word) {
    const low = word.toLowerCase();
    const gloss = q.keywords.find((k) => k.word.toLowerCase() === low)?.meaning ?? WORD_GLOSSARY[low];
    return gloss ? `${word} 在这里是“${gloss}”的意思。你想试着答一下这题吗？` : undefined;
  }
  return GENERAL_MEANING.test(text) ? `${q.meaning} 你想试着答一答吗？` : undefined;
};
