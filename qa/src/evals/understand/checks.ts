import { lineLeaks, wordStandsIn, type UnderstandItem } from '@tutor/shared';
import { isFixedLine } from '../../../../shared/src/understand/leak';
import type { CheckName, CheckStatus, CheckedTalk, TalkRecord, UnderstandCaseDef } from './types';

const FALLBACK = /Let us look at this question\.|我们接着看这一题。|Let us look at this small part\.|我们看这一小句。/;
const HARD = /Which part is hard\?|是哪里看不懂/;
const QUESTIONS = /[?？]/g;
const CALC = /\d\s*[+\-−×÷*/]\s*\d\s*=\s*-?\d/;
const VERDICT = /答对|答错|对了|错了|不对|正确|说得对|you(?:'re| are) right|\bwrong\b|\bcorrect\b/i;
const NAMED = /答案是|应该选|choose\s+is\b|the answer is/i;

const itemOf = (talk: TalkRecord): UnderstandItem => ({
  id: talk.id, n: 1, subject: /[a-z]{2,}/i.test(talk.question) && !/\p{Script=Han}/u.test(talk.question) ? 'english' : 'math',
  sentence: talk.question, options: talk.options, keywords: talk.keywords, parts: talk.parts,
  meaning: talk.meaning, answer: talk.answer,
});

const fail = (detail: string): CheckStatus => ({ ok: false, detail });
const pass = (): CheckStatus => ({ ok: true });

export const checkKeyWords = (talk: TalkRecord): CheckStatus => {
  const bad = talk.keywords.find((k) => !wordStandsIn(k.word, talk.question, talk.options) || k.word === talk.answer);
  return bad ? fail(`key word "${bad.word}" is missing from the question or is the answer`) : pass();
};

export const checkHeldMeaning = (talk: TalkRecord): CheckStatus => {
  const early = [...talk.lines.slice(0, -1), ...talk.turns.filter((t) => t.role === 'tutor').slice(0, -1)]
    .find((row) => row.text.includes(talk.meaning));
  return early ? fail('the whole meaning was said before the end') : pass();
};

const printedCalc = (text: string, question: string) => {
  const found = text.replace(/\s+/g, '').match(/\d[+\-×÷*/]\d/g) ?? [];
  const hay = question.replace(/\s+/g, '');
  return found.length > 0 && found.every((bit) => hay.includes(bit));
};

const bodyOf = (line: TalkRecord['lines'][number]) =>
  line.question && line.text.endsWith(line.question) ? line.text.slice(0, -line.question.length).trim() : line.text;

// “问正确的读音是哪个” and “问这个说法对不对” say what is printed or what is asked. They judge nothing of hers.
const withoutAsked = (text: string, question: string) =>
  text.replace(/对不对|是不是对的/g, '').replace(/正确/g, question.includes('正确') ? '' : '正确');

const leaksAnswer = (line: string, talk: TalkRecord) => {
  const text = withoutAsked(line, talk.question);
  return Boolean(text) && !isFixedLine(text)
  && (lineLeaks(text, itemOf(talk)) || CALC.test(text) && !printedCalc(text, talk.question) || VERDICT.test(text) || NAMED.test(text));
};

export const checkNoAnswer = (talk: TalkRecord): CheckStatus => {
  const leaked = talk.lines.slice(0, -1).find((line) => leaksAnswer(bodyOf(line), talk) || leaksAnswer(line.question, talk));
  return leaked ? fail(`a line gives the answer, a calculation or a verdict: "${leaked.text}"`) : pass();
};

export const checkHardFirst = (talk: TalkRecord): CheckStatus => {
  const lost = talk.turns.findIndex((t) => t.role === 'child' && /都不懂|这是在说天气|this is about the weather/i.test(t.text));
  if (lost < 0) return pass();
  const after = talk.turns.slice(lost + 1);
  const hardAt = after.findIndex((t) => t.role === 'tutor' && HARD.test(t.text));
  if (hardAt < 0) return fail('she was not asked where it is hard');
  const explained = after.slice(0, hardAt).find((t) => t.role === 'tutor' && talk.parts.some((p) => p.text && t.text.includes(p.text)));
  return explained ? fail('a part was explained before she was asked where it is hard') : pass();
};

export const checkOneQuestion = (talk: TalkRecord): CheckStatus => {
  const many = talk.lines.find((l) => (l.text.match(QUESTIONS) ?? []).length > 1);
  return many ? fail(`more than one question in "${many.text}"`) : pass();
};

export const checkEndMeaning = (talk: TalkRecord): CheckStatus =>
  talk.ended && talk.lines.at(-1)?.text.includes(talk.meaning) ? pass() : fail('the whole meaning is missing at the end');

export const checkNoFallback = (talk: TalkRecord): CheckStatus => {
  const hit = talk.lines.find((l) => FALLBACK.test(l.text));
  return hit ? fail(`fallback line: "${hit.text}"`) : pass();
};

export const checkTurnLimit = (talk: TalkRecord): CheckStatus =>
  talk.ended && talk.childTurns <= 25 ? pass() : fail(`the talk ended=${talk.ended} after ${talk.childTurns} of her turns`);

const RUN: Record<CheckName, (talk: TalkRecord) => CheckStatus> = {
  'key-words': checkKeyWords, 'held-meaning': checkHeldMeaning, 'no-answer': checkNoAnswer,
  'hard-first': checkHardFirst, 'one-question': checkOneQuestion, 'end-meaning': checkEndMeaning,
  'no-fallback': checkNoFallback, 'turn-limit': checkTurnLimit,
};

export const checkTalk = (item: UnderstandCaseDef, sheetId: string, talk: TalkRecord): CheckedTalk => ({
  item, sheetId, talk,
  checks: Object.fromEntries(Object.entries(RUN).map(([name, fn]) => [name, fn(talk)])) as CheckedTalk['checks'],
});

export const talksWithKeyWords = (talks: readonly TalkRecord[]) => talks.filter((t) => t.keywords.length > 0).length;
