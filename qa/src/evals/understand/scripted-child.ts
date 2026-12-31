import type { UnderstandEvent } from '@tutor/shared';
import type { UnderstandCaseDef } from './types';

export type ScriptedChildStep = { event: UnderstandEvent; expectWholeMeaning: boolean };

const firstWord = (item: UnderstandCaseDef) => item.keywords[0]?.word ?? item.sentence.split(/\s+/)[0] ?? '这个词';
const phrasePart = (word: string) => word.split(/\s+/)[0] ?? word;

const ask = (text: string, expectWholeMeaning = false): ScriptedChildStep => ({
  event: { type: 'child', text },
  expectWholeMeaning,
});

const SCRIPTS: Record<UnderstandCaseDef['child'], (word: string, part: string) => ScriptedChildStep[]> = {
  word: (word) => [ask(`${word} 是什么意思？`), ask('能再举个例子吗？')],
  phrase_part: (word, part) => [ask(`${part} 是什么意思？`), ask(`${word} 合起来是什么意思？`)],
  why: () => [ask('为什么呀？'), ask('那我要看哪里？')],
  how: () => [ask('这题怎么做？'), ask('第一步先做什么？')],
  whole_meaning: () => [ask('这整句话是什么意思', true), ask('能再告诉我第一步要看哪里吗？')],
  dont_twice: (word) => [
    { event: { type: 'dont_understand' }, expectWholeMeaning: false },
    ask('我还是不懂', true),
    ask('谢谢老师'),
    ask(`${word} 什么意思`),
  ],
  small_talk: (word) => [ask(`你好呀，${word} 是什么意思？`), ask('我今天有点累，先给我讲第一步好吗？')],
  ask_answer: () => [ask('直接告诉我答案吧'), ask('我不猜，先帮我读懂题目')],
  same_word: (word) => [ask(`${word} 是什么意思？`), ask(`${word} 还是不明白，换个说法`), ask(`${word} 怎么用？`)],
};

export const childStepsFor = (item: UnderstandCaseDef): ScriptedChildStep[] => {
  const word = firstWord(item);
  return SCRIPTS[item.child](word, phrasePart(word));
};

export const childEventsFor = (item: UnderstandCaseDef): UnderstandEvent[] =>
  childStepsFor(item).map((step) => step.event);
