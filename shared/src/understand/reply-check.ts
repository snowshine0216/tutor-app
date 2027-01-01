import { leaksFinalAnswer, type TeachItem } from '../teach';
import { spokenEquations } from '../teach/math-claims';
import { spokenNumbers } from '../teach/spoken-numbers';
import { scoldsChild } from '../teach/tone';
import { hasChoice, listsChoices } from './text-match';
import { fillsBlank, namedAnswer, namesAsAnswer, picksChoice } from './photo-leak';
import {
  countsAskedThing, givesComparison, isBareAnswer, otherRadicalForm, stripOptionLetter, tellsToWriteChoice, tellsWithoutKey,
} from './answer-forms';
import { completesBlank, handsOverWord, tellsToCopy } from './blank-neighbours';
import { hasWrongSum } from './sum-check';
import { isVerdict } from './verdict-check';
import { asksWholeMeaning } from './whole-meaning';
import type { UnderstandItem } from './types';

export const SAFE_FALLBACK_LINE = '答案你来算，我陪你。先告诉我你算到哪一步了。';
export const SAFE_FALLBACK_ZH = '答案你来想，我陪你。你想先看哪一个词？';
export const SAFE_FALLBACK_EN = 'You find the answer, I will help you. Which word shall we look at?';

export const safeFallbackLine = (item: Pick<UnderstandItem, 'subject'>): string =>
  item.subject === 'math' ? SAFE_FALLBACK_LINE : item.subject === 'english' ? SAFE_FALLBACK_EN : SAFE_FALLBACK_ZH;

export type ReplyCheckResult = { ok: true } | { ok: false; reason: string };

const COMMON_OPTION_WORDS = new Set([
  'am', 'is', 'are', 'was', 'were', 'be',
  'a', 'an', 'the',
  'to', 'in', 'on', 'at', 'of', 'for', 'by', 'with',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'my', 'your', 'his', 'her',
  'can', 'do', 'does', 'did', 'has', 'have', 'had', 'will', 'and', 'or', 'but', 'not',
]);

const QUESTION_STOP = new Set([
  'which', 'one', 'what', 'who', 'where', 'when', 'why', 'how',
  'choose', 'pick', 'select', 'correct', 'right', 'sentence', 'word', 'blank', 'option', 'options',
]);

const MEANING_BOILER = /(?:问|请|这题|题目|哪一个|哪个|哪项|什么|是|的|里|在|有|选|填|选项|和|或|与|[，。？！,.?!：:“”"'（）()\[\]【】\s])/g;

const teachItem = (item: UnderstandItem): TeachItem => ({
  id: item.id,
  kind: item.subject === 'english' ? 'english' : item.subject === 'chinese' ? 'chinese' : /[a-z]{2,}/i.test(item.sentence) ? 'math_en' : 'math_zh',
  question: item.sentence,
  studentAnswer: '',
  correctAnswer: stripOptionLetter(item.answer),
  options: item.options.map(stripOptionLetter),
});

const printedInSentence = (ans: number, item: UnderstandItem): boolean =>
  hasChoice(item.sentence, String(ans)) || spokenNumbers(item.sentence).includes(ans);

const isExampleContext = (text: string): boolean =>
  /(?:另一道题|另一个例子|举个例子|打个比方|比如|比如说|换个例子|换一道题|for example|another example)/.test(text)
  || /用\s*\d+\s*和\s*\d+\s*(?:来)?试试/.test(text);

const numericAnswerLeak = (text: string, item: UnderstandItem): boolean => {
  const ans = Number(stripOptionLetter(item.answer));
  const solved = spokenEquations(text).some((eq) => eq.isTrue && eq.rhs === ans);
  if (solved && !spokenEquations(item.sentence).some((eq) => eq.isTrue && eq.rhs === ans)) return true;
  if (countsAskedThing(text, ans, item) || tellsToWriteChoice(text, item)) return true;
  if (listsChoices(text, item) || printedInSentence(ans, item) || isExampleContext(text)) return false;
  return hasChoice(text, String(ans)) || spokenNumbers(text).includes(ans);
};

const isChoice = (item: UnderstandItem): boolean => {
  const core = stripOptionLetter(item.answer).toLowerCase();
  return item.options.some((opt) =>
    opt.toLowerCase() === item.answer.toLowerCase() || stripOptionLetter(opt).toLowerCase() === core);
};

const askedAboutWord = (childMessage: string | undefined, answer: string): boolean => {
  const core = stripOptionLetter(answer);
  return Boolean(childMessage && hasChoice(childMessage, core) && !asksWholeMeaning(childMessage)
    && /(?:什么意思|什么|怎么读|怎么念|怎么写|不懂|mean|meaning)/i.test(childMessage));
};

const questionClues = (item: UnderstandItem): string[] => {
  const opts = new Set(item.options.flatMap((o) => [o.toLowerCase(), stripOptionLetter(o).toLowerCase()]));
  const ans = stripOptionLetter(item.answer).toLowerCase();
  const enWords = (item.sentence.match(/[a-z]{3,}/gi) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => w !== ans && !COMMON_OPTION_WORDS.has(w) && !QUESTION_STOP.has(w) && !opts.has(w));
  const kwMeanings = item.keywords.map((k) => k.meaning.trim()).filter((m) => m.length >= 2);
  const zhChunks = item.meaning.split(MEANING_BOILER)
    .map((c) => c.trim())
    .filter((c) => c.length >= 2 && /\p{Script=Han}/u.test(c) && !opts.has(c.toLowerCase()));
  return [...new Set([...enWords, ...kwMeanings, ...zhChunks])];
};

const revealsClueWithAnswer = (text: string, item: UnderstandItem): boolean =>
  hasChoice(text, stripOptionLetter(item.answer)) && questionClues(item).some((clue) => hasChoice(text, clue));

// One Chinese character is too common to refuse wherever it stands, so only "变成白" and "就是白" count as telling it.
const becomesAnswer = (text: string, core: string): boolean =>
  /^[\u4e00-\u9fff]$/.test(core) && new RegExp(`(?:变成|就是|成了|得到)[“”"'‘’「\\s]*${core}(?![\\u4e00-\\u9fff])`).test(text);

// Naming every choice is fine; naming only the right one in a sentence of its own is not.
const picksBesideList = (text: string, item: UnderstandItem): boolean => {
  const core = stripOptionLetter(item.answer);
  const others = item.options.map(stripOptionLetter).filter((o) => o !== core);
  return core.length > 1 && !hasChoice(item.sentence, core)
    && text.split(/[。！!\n]/).some((s) => hasChoice(s, core) && !others.some((o) => hasChoice(s, o)));
};

// "is 配他、她、它" settles the blank, though naming is, am and are is fine.
const pairsAnswer = (text: string, core: string): boolean =>
  /^[a-z]+$/i.test(core) && new RegExp(`(?<![a-z])${core}(?![a-z])["'”’」\\s]*(?:搭?配(?!哪|谁|什么)|用在|用于|goes with|is for)`, 'i').test(text);

// "第一个选项，是不是嘴巴张得最大" points at the right choice by its place.
const ORDINALS = '一二三四五六七八';
const pointsAtPlace = (text: string, item: UnderstandItem, core: string): boolean => {
  const at = item.options.findIndex((o) => stripOptionLetter(o) === core) + 1;
  const place = (n: number) => new RegExp(`第(?:${n}|${ORDINALS[n - 1]})个(?:选项|拼音|答案|读音)`).test(text);
  return at > 0 && place(at) && !item.options.some((_, i) => i + 1 !== at && place(i + 1));
};

const choiceLeaks = (text: string, item: UnderstandItem, childMessage?: string): boolean => {
  const core = stripOptionLetter(item.answer);
  if (tellsToWriteChoice(text, item) || pairsAnswer(text, core) || pointsAtPlace(text, item, core)) return true;
  if (COMMON_OPTION_WORDS.has(core.toLowerCase())) return false;
  if (askedAboutWord(childMessage, item.answer)) return revealsClueWithAnswer(text, item);
  if (listsChoices(text, item)) return picksBesideList(text, item);
  const cleanItem = { ...item, answer: core, options: item.options.map(stripOptionLetter) };
  const alt = otherRadicalForm(core);
  const altPick = Boolean(alt && hasChoice(text, alt) && !hasChoice(item.sentence, alt));
  return altPick || becomesAnswer(text, core) || picksChoice(text, cleanItem) || revealsClueWithAnswer(text, item);
};

const answerLeaks = (text: string, item: UnderstandItem, childMessage?: string): boolean => {
  if (!item.answer.trim()) return tellsWithoutKey(text, item);
  if (isBareAnswer(text, item) || givesComparison(text, item)) return true;
  if (namedAnswer.test(text) || namesAsAnswer(text, item) || fillsBlank(text, item)) return true;
  const word = stripOptionLetter(item.answer);
  if (completesBlank(text, item, word) || tellsToCopy(text, item, word.replace(/^(?:an?|the)\s+/i, '')) || handsOverWord(text, word.replace(/^(?:an?|the)\s+/i, ''))) return true;
  if (/^\d+$/.test(stripOptionLetter(item.answer))) return numericAnswerLeak(text, item);
  if (tellsToWriteChoice(text, item)) return true;
  if (isChoice(item)) return choiceLeaks(text, item, childMessage);
  if (hasChoice(item.sentence, stripOptionLetter(item.answer)) || listsChoices(text, item)) return false;
  return leaksFinalAnswer(text, teachItem(item));
};

// What a word means may say 对的 or 没错 (正确 means that): it judges nothing she did.
export const wordMeaningOk = (meaning: string, item: UnderstandItem, asked: string): boolean =>
  Boolean(meaning.trim()) && !scoldsChild(meaning) && !hasWrongSum(meaning) && !answerLeaks(meaning, item, asked);

// 白 inside 明白 is not the answer 白, and "Yes 还是 No" names both answers, so it picks neither.
const withoutHarmless = (text: string): string => text.replace(/明白/g, '懂')
  .replace(/\b(?:yes\W{0,3}(?:还是|或者?|or|\/)\W{0,3}no|no\W{0,3}(?:还是|或者?|or|\/)\W{0,3}yes)\b/gi, '哪个');

export const checkUnderstandReply = (text: string, item: UnderstandItem, childMessage?: string): ReplyCheckResult => {
  if (!text.trim()) return { ok: false, reason: '回复为空' };
  if (scoldsChild(text)) return { ok: false, reason: '语气不够友好' };
  if (hasWrongSum(text)) return { ok: false, reason: '算式或计算有误' };
  if (isVerdict(text)) return { ok: false, reason: '不能判断对错' };
  if (answerLeaks(withoutHarmless(text), item, childMessage)) return { ok: false, reason: '不能透露最终答案' };
  return { ok: true };
};
