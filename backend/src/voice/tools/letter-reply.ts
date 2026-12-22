// F03: what her reply means while "Do you mean the letter X?" is open. Pure.
// A right answer is recognised first. Otherwise only a clear yes or clear letters are graded; all else asks again.
import { assessReadingAnswer, blankSize, englishPart, extractMeaningWord, extractPronounceWord, fittingWord, framing, isHelpQuestion, namedLetters, spokenWords, strip, type KeyedReading } from '@tutor/shared';
import { needsHelp } from '../../brain/reading-intent';

type LetterReply =
  | { kind: 'confirm' | 'again' | 'reopen' | 'skip' | 'pass' }
  | { kind: 'answer' | 'ask'; letter: string };

const NAV = /^(?:(?:yes|yeah|ok|okay|好的|好|嗯|那|走吧) ?)*(?:(?:go )?next(?: one)?|下一题|换下一题|继续|go on|go to the next one|skip|跳过这题|跳过)(?: ?(?:please|next(?: one)?|下一题))*$/;
const YES = /^(?:(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure)(?![a-z])|是的|对的|对呀|对啊|对|是|嗯+|好的|好呀|好啊|好) ?/;
const NO = /^(?:(?:no|nope|nah)(?![a-z])|不是|不对|不(?![知会懂明太])) ?/;
const NEGATED = /\bnot\b|n't\b|不是|不对/;
const REFUSAL = /(?<![a-z])(?:no|not|never)(?![a-z])|[a-z]+n't|不是|不对|不要/g;
// A reply opening with a real yes is mixed, not a refusal ("嗯" alone is only a hesitation).
const AGREES = /^(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure|是的|对|好)/;
const TRAILING_NAV = /(?:[，,\s]+|\b)(?:下一题|跳过|next one|next)[.!。！？\s]*$/i;

// The answer as the key accepts it, when these words are right on their own.
const accepted = (q: KeyedReading, said: string) => {
  const a = assessReadingAnswer(q, said.replace(TRAILING_NAV, ''));
  return a.kind === 'verdict' && a.verdict.right ? a.verdict.answer : undefined;
};

const framed = (q: KeyedReading) => framing(blankSize(q.answerSpec));

const named = (q: KeyedReading, text: string) => namedLetters(text, blankSize(q.answerSpec));

// Letters that could be her new answer: enough for the blank, and no word among them that fits the printed pattern.
const fresh = (q: KeyedReading, text: string) => {
  const found = named(q, text);
  const enough = found && found.letter.length >= Math.min(2, blankSize(q.answerSpec));
  return enough && !fittingWord(found.words, q.answerSpec) ? found : undefined;
};

const newLetter = (found: { letter: string; plain: boolean }): LetterReply =>
  ({ kind: found.plain ? 'answer' : 'ask', letter: found.letter });

const afterYes = (q: KeyedReading, body: string, pending: string): LetterReply => {
  const rest = strip(body, [YES, ...framed(q)]);
  const right = accepted(q, rest);
  if (right) return { kind: 'answer', letter: right };
  // Letters she names after a yes ("yes, pea") are asked about, right or not.
  const found = fresh(q, rest);
  if (found && !found.plain && found.letter !== pending) return newLetter(found);
  return { kind: !rest || named(q, rest)?.letter === pending ? 'confirm' : 'again' };
};

// A refusal anywhere beside the letters asked about ("B, no", "oh no, B") takes them back.
const takesBack = (q: KeyedReading, body: string, pending: string) => {
  const rest = body.replace(REFUSAL, ' ').replace(/\s+/g, ' ').trim();
  return !AGREES.test(body) && rest !== body && named(q, strip(rest, [YES, ...framed(q)]))?.letter === pending;
};

// What she just refused is never her answer.
const afterNo = (q: KeyedReading, said: string, body: string, pending: string): LetterReply => {
  // "不是 B" is "not B"; a correction pauses first ("不是，是 P").
  if (/^\s*不是\s*[a-z]/i.test(said)) return { kind: 'reopen' };
  const rest = strip(body, [NO, ...framed(q)]);
  const right = accepted(q, rest);
  if (right) return { kind: 'answer', letter: right };
  const found = fresh(q, rest);
  return found && found.letter !== pending ? newLetter(found) : { kind: 'reopen' };
};

const unprefixed = (q: KeyedReading, body: string, pending: string): LetterReply => {
  const rest = strip(body, framed(q));
  const right = accepted(q, rest);
  if (right) return { kind: 'answer', letter: right };
  if (named(q, rest)?.letter === pending) return { kind: 'confirm' };
  const found = fresh(q, rest);
  if (found) return newLetter(found);
  return { kind: NEGATED.test(body) ? 'reopen' : 'again' };
};

// A Chinese "not" or "wrong" ("B 错了", "别填 B"); "没错" means right.
const ZH_NEGATOR = /不|别|错(?<!没错)|没(?!错)/;

// With Chinese around it, only the English is her answer: judged exactly like an English reply.
const mixedReply = (q: KeyedReading, said: string, english: string, pending: string): LetterReply =>
  (ZH_NEGATOR.test(said) ? { kind: 'reopen' } : letterReply(q, english, pending));

// "I mean U" corrects herself; it does not ask what something means.
export const asksForHelp = (heard: string) => {
  const said = heard.replace(/\bi meant?\b/gi, ' ');
  return needsHelp(said) || isHelpQuestion(said) || Boolean(extractMeaningWord(said) || extractPronounceWord(said));
};

export function letterReply(q: KeyedReading, said: string, pending: string): LetterReply {
  const body = spokenWords(said);
  if (asksForHelp(said)) return { kind: 'pass' };
  if (NAV.test(body)) return { kind: 'skip' };
  if (accepted(q, said)) return { kind: 'pass' };
  if (takesBack(q, body, pending)) return { kind: 'reopen' };
  if (NO.test(body)) return afterNo(q, said, body, pending);
  const english = englishPart(said);
  // A lone "yes" among Chinese ("yes 好难啊") is left to the whole reply below.
  if (english && strip(spokenWords(english), [YES])) return mixedReply(q, said, english, pending);
  if (YES.test(body)) return afterYes(q, body, pending);
  return unprefixed(q, body, pending);
}
