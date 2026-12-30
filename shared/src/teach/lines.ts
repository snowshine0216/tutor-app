// Single source of truth for every spoken line the engine builds from a TeachPlan.
// Both engine.ts and plan.ts call these functions so plan validation cannot drift from runtime speech.
import { hasSingleOption, leaksFinalAnswer } from './answer-leak';
import { numberReply } from './numbers';
import type { TalkLanguage, TeachItem, TeachStep } from './types';

export const stepQuestion = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'zh' && step.questionZh ? step.questionZh : step.question;

export const stepHint = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'zh' && step.hintZh ? step.hintZh : step.hint;

const stepTogether = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'zh' && step.togetherZh ? step.togetherZh : step.together;

const trimEndPunct = (s: string): string => s.trim().replace(/[。！!，,]+$/g, '');

const quote = (text: string) => `“${text.trim().replace(/“/g, '‘').replace(/”/g, '’')}”`;

const worksheetPrelude = (item: TeachItem, lang: TalkLanguage): string => {
  const answer = item.studentAnswer.trim();
  if (lang === 'en') return answer ? `You chose ${quote(answer)}. ` : '';
  return answer ? `你写的是${quote(answer)}，我们一起看看。` : '我们一起看看这题。';
};

export const afterWorksheetQuote = (text: string, item: TeachItem, lang: TalkLanguage): string => {
  const prelude = worksheetPrelude(item, lang);
  return text.startsWith(prelude) ? text.slice(prelude.length) : text;
};

export const startLine = (item: TeachItem, firstStep: TeachStep, lang: TalkLanguage): string => {
  const question = stepQuestion(firstStep, lang);
  const line = worksheetPrelude(item, lang) + question;
  return leaksFinalAnswer(line, item) && !leaksFinalAnswer(question, item) ? question : line;
};

export const nextLine = (step: TeachStep, lang: TalkLanguage, prefix?: string): string =>
  `${prefix ?? (lang === 'en' ? 'Right! ' : '对！')}${stepQuestion(step, lang)}`;

export const softMissLine = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'en' ? `That's okay! ${stepHint(step, lang)}` : `没关系，我们换个小提示。${stepHint(step, lang)}`;

export const togetherAdvanceLine = (
  step: TeachStep,
  nextStep: TeachStep | null,
  closingQ: string,
  lang: TalkLanguage,
  nextLang: TalkLanguage = lang,
): string => `${stepTogether(step, lang)}${lang === 'en' || nextLang === 'en' ? ' ' : ''}${nextStep ? stepQuestion(nextStep, nextLang) : closingQ}`;

export const silenceLine = (prompt: string, lang: TalkLanguage): string =>
  lang === 'en' ? `Take your time. ${prompt}` : `慢慢想，没关系。${prompt}`;

export const ackLine = (prompt: string, lang: TalkLanguage): string =>
  lang === 'en' ? `Try saying it! ${prompt}` : `试着说一说你的想法吧。${prompt}`;

export const clarifyLine = (prompt: string, lang: TalkLanguage): string =>
  lang === 'en' ? `I didn't catch that. ${prompt}` : `我没听清楚，请再说一次。${prompt}`;

export const englishZhLine = (step: TeachStep): string => stepQuestion(step, 'zh');

export const closingDontUnderstandLine = (closingQ: string, lang: TalkLanguage): string =>
  lang === 'en' ? `No problem, let's keep it simple. ${closingQ}` : `没关系，用你自己的话说就行。${closingQ}`;

export const closingLine = (item: TeachItem, closingQ: string, usedTogether: boolean, lang: TalkLanguage): string => {
  const ans = quote(item.correctAnswer);
  if (item.kind === 'english') {
    const lead = usedTogether ? `Yes, we got ${ans} together!` : `Yes, ${ans}!`;
    return `${lead} ${closingQ}`;
  }
  if (item.kind === 'chinese') {
    const lead = usedTogether ? `对，我们一起找到 ${ans} 了！` : `对，答案是 ${ans}，是你自己想出来的！`;
    return `${lead}${closingQ}`;
  }
  const lead = usedTogether ? `对，我们一起算出 ${ans} 了！` : `对，答案是 ${ans}，是你自己算出来的！`;
  return `${lead}${closingQ}`;
};

export const endLine = (item: TeachItem, activeNoteTopic: string | undefined, lang: TalkLanguage): string => {
  const ans = quote(item.correctAnswer);
  if (lang === 'en') {
    return activeNoteTopic ? `Great job, we used ${quote(activeNoteTopic)}! The answer is ${ans}.` : `Great job! The answer is ${ans}.`;
  }
  return activeNoteTopic ? `太棒了，今天用了${quote(activeNoteTopic)}！答案是 ${ans}。` : `太棒了！答案是 ${ans}。`;
};

export const revealLine = (item: TeachItem, lang: TalkLanguage): string => {
  const ans = quote(item.correctAnswer);
  return lang === 'en' ? `The answer is ${ans}.` : `答案是 ${ans}。`;
};

export const answerHintLine = (hint: string, lang: TalkLanguage): string =>
  lang === 'en' ? `Okay, a smaller hint. ${hint}` : `好，先看一个小提示。${hint}`;

export const endDontKnowLine = (item: TeachItem, firstStep: TeachStep, lang: TalkLanguage): string => {
  const summary = trimEndPunct(stepTogether(firstStep, lang));
  return lang === 'en'
    ? `First: ${summary}. The answer is ${quote(item.correctAnswer)}.`
    : `没关系，这题第一步是：${summary}。答案是 ${quote(item.correctAnswer)}。`;
};

export const HOW_PROMPT = '你是怎么想的？';
export const HOW_PROMPT_EN = 'How did you work it out?';
export const howPrompt = (lang: TalkLanguage): string => lang === 'en' ? HOW_PROMPT_EN : HOW_PROMPT;
export const HOW_QUESTION = `哇，你算出答案了！${HOW_PROMPT}`;
export const howQuestion = (lang: TalkLanguage): string =>
  lang === 'en' ? `You got it! ${HOW_PROMPT_EN}` : HOW_QUESTION;
export const closingPrompt = (closingQ: string, item: TeachItem, lang: TalkLanguage): string =>
  item.kind === 'english' && lang === 'zh' && !/[\u3400-\u9fff]/.test(closingQ) ? '你是怎么知道的？' : closingQ;
export const STOP_LINE = '好呀，我们先停在这里，想听再叫我。';
export const MAX_TURNS_LINE = '今天我们聊了不少，先歇一歇吧。';
export const SUSPECT_LINE = '这题需要和大人一起看哦。';

export const focusedReplyLine = (step: TeachStep, item: TeachItem, lang: TalkLanguage): string => {
  const check = step.check;
  const number = check.kind === 'calc' ? typeof check.expected === 'number' : check.accepted.every((key) => numberReply(key) !== null);
  if (number) return lang === 'en' ? 'Can you say just the number?' : '可以只说数字吗？';
  const choices = check.kind === 'accepted' ? [check.accepted[0], check.wrong?.[0]] : item.options?.slice(0, 2);
  if (choices?.[0] && choices[1]) {
    const options = choices.map((choice) => quote(choice!)).join(lang === 'en' ? ' or ' : '还是');
    const question = lang === 'en' ? `Would you say ${options}?` : `你可以选${options}？`;
    if (question.length <= 65 && !leaksFinalAnswer(question, item) && !hasSingleOption(question, item)) return question;
  }
  return lang === 'en' ? 'Can you say just your answer?' : '只说你的答案，可以吗？';
};
