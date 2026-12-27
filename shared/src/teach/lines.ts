// Single source of truth for every spoken line the engine builds from a TeachPlan.
// Both engine.ts and plan.ts call these functions so plan validation cannot drift from runtime speech.
import type { TalkLanguage, TeachItem, TeachStep } from './types';

export const stepQuestion = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'zh' && step.questionZh ? step.questionZh : step.question;

export const stepHint = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'zh' && step.hintZh ? step.hintZh : step.hint;

const stepTogether = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'zh' && step.togetherZh ? step.togetherZh : step.together;

const trimEndPunct = (s: string): string => s.trim().replace(/[。！!，,]+$/g, '');

export const startLine = (item: TeachItem, firstStep: TeachStep, lang: TalkLanguage): string => {
  const first = stepQuestion(firstStep, lang);
  const wrote = item.studentAnswer.trim();
  if (lang === 'en') return wrote ? `You chose "${wrote}". ${first}` : first;
  return wrote ? `你写的是 ${wrote}，我们一起看看。${first}` : `我们一起看看这题。${first}`;
};

export const nextLine = (step: TeachStep, lang: TalkLanguage, prefix?: string): string =>
  `${prefix ?? (lang === 'en' ? 'Right! ' : '对！')}${stepQuestion(step, lang)}`;

export const softMissLine = (step: TeachStep, lang: TalkLanguage): string =>
  lang === 'en' ? `That's okay! ${stepHint(step, lang)}` : `没关系，我们换个小提示。${stepHint(step, lang)}`;

export const missTwiceLine = (item: TeachItem, step: TeachStep, lang: TalkLanguage): string => {
  const hint = stepHint(step, lang);
  if (lang === 'en') return `No worries, check the clue. ${hint}`;
  if (item.kind === 'english') return `没关系，我们看看提示词。${hint}`;
  if (item.kind === 'chinese') return `没关系，我们慢一点再读提示。${hint}`;
  return `没关系，我们用手指或圆点来数一数。${hint}`;
};

export const togetherAdvanceLine = (
  step: TeachStep,
  nextStep: TeachStep | null,
  closingQ: string,
  lang: TalkLanguage,
): string => `${stepTogether(step, lang)}${nextStep ? stepQuestion(nextStep, lang) : closingQ}`;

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
  const ans = item.correctAnswer;
  if (item.kind === 'english') {
    const lead = usedTogether ? `Yes, we got "${ans}" together!` : `Yes, "${ans}"!`;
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
  const ans = item.correctAnswer;
  if (lang === 'en') {
    return activeNoteTopic ? `Great job, we used "${activeNoteTopic}"! The answer is "${ans}".` : `Great job! The answer is "${ans}".`;
  }
  return activeNoteTopic ? `太棒了，今天用了“${activeNoteTopic}”！答案是 ${ans}。` : `太棒了！答案是 ${ans}。`;
};

export const endDontKnowLine = (item: TeachItem, firstStep: TeachStep, lang: TalkLanguage): string => {
  const summary = trimEndPunct(stepTogether(firstStep, lang));
  return lang === 'en'
    ? `That's okay, step one is: ${summary}. The answer is "${item.correctAnswer}".`
    : `没关系，这题第一步是：${summary}。答案是 ${item.correctAnswer}。`;
};

export const HOW_QUESTION = '哇，你算出答案了！你是怎么想的？';
export const STOP_LINE = '好呀，我们先停在这里，想听再叫我。';
export const MAX_TURNS_LINE = '今天我们聊了不少，先歇一歇吧。';
export const SUSPECT_LINE = '这题需要和大人一起看哦。';
