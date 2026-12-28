import { extractMeaningWord, extractPronounceWord, isHelpQuestion, optionIndex, type Subject } from '@tutor/shared';
import { needsHelp } from './reading-intent';
import { isMethodQuestion } from './note-intent';

const READING_NEXT = /^(?:(?:耶|好|嗯|那|走吧|继续)[，,\s]*)*(?:下一题|换下一题|跳过|跳过这题|next|next one|skip|go to the next one|go next)(?:[，,\s]*(?:下一题|next|next one))*[.!。！？\s]*$/i;
const ANSWER_NEXT = /(?:[，,\s]+(?:next one|next)|下一题|跳过)[.!。！？\s]*$/i;
const VERIFY = /对吗|对不对|正确吗|是不是对的|是对的吗|有没有答对|\b(?:am i right|is my answer (?:right|correct)|is it|is that|is this)\b[^.!]*$|\bright[?？]$/i;
const READ = /读题|读一遍|读一下|念题|念一遍|读这|念这|再读|重读|题意|选项.*(?:原文|是什么)|再举个例子|举(?:个|一个)例子|这题.*问什么|\bread (?:it|this|the|question|again)\b|\brepeat\b/i;

// Only the printed options can disambiguate an utterance that sounds like a question.
export const readingIntent = (text: string, options: readonly string[]) => {
  const words = text.trim();
  if (!words) return 'help';
  if (optionIndex(words, options) >= 0) return 'answer';
  if (READING_NEXT.test(words) || ANSWER_NEXT.test(words)) return 'next';
  if (extractMeaningWord(words) || extractPronounceWord(words)) return 'help';
  if (VERIFY.test(words)) return 'check';
  if (/^(?:how|why)$/i.test(words) || READ.test(words) || needsHelp(words) || isMethodQuestion(words) || isHelpQuestion(words) || /[?？]$/.test(words)) return 'help';
  return 'answer';
};

export const readingReceipt = (subject: Subject, kind: 'answer' | 'check', invite = false) => {
  if (subject === 'english') return kind === 'check'
    ? "Let's finish this page first, then check it together, okay?"
    : "Okay, write it down! We'll check when the page is done." + (invite ? ' Shall we look at the next question?' : '');
  return kind === 'check' ? '先把这页写完，再去检查作业一起看，好吗？'
    : '好，把它写在纸上吧。整页写完，去检查作业看看。' + (invite ? '要看下一题吗？' : '');
};

export const readingEnd = (subject: Subject) => subject === 'english' ? 'That was the last question!' : '这已经是最后一题啦！';
