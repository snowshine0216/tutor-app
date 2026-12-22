// F03: what her reply means while "Do you mean the letter X?" is open. Pure.
// Only a clear yes, a clear letter or a right answer is graded. Everything else saves nothing and asks again.
import { assessReadingAnswer, extractMeaningWord, extractPronounceWord, fittingWord, FRAME, isHelpQuestion, namedLetter, spokenWords, strip, TAIL, type KeyedReading } from '@tutor/shared';
import { needsHelp } from '../../brain/reading-intent';

type LetterReply =
  | { kind: 'confirm' | 'again' | 'reopen' | 'skip' | 'pass' }
  | { kind: 'answer' | 'ask'; letter: string };

const NAV = /^(?:(?:yes|yeah|ok|okay|好的|好|嗯|那|走吧) ?)*(?:(?:go )?next(?: one)?|下一题|换下一题|继续|go on|go to the next one|skip|跳过这题|跳过)(?: ?(?:please|next(?: one)?|下一题))*$/;
const YES = /^(?:(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure)(?![a-z])|是的|对的|对呀|对啊|对|是|嗯+|好的|好呀|好啊|好) ?/;
const NO = /^(?:(?:no|nope|nah)(?![a-z])|不是|不对|不(?![知会懂明太])) ?/;
const NEGATED = /\bnot\b|n't\b|不是|不对/;
const TRAILING_NAV = /(?:[，,\s]+|\b)(?:下一题|跳过|next one|next)[.!。！？\s]*$/i;

// The one letter the words name; none when a word among them fits the printed pattern, which stays a word.
const oneLetter = (q: KeyedReading, text: string) => {
  const named = namedLetter(text);
  const pattern = q.answerSpec?.kind === 'english-fill' ? q.answerSpec.pattern : undefined;
  return named && !fittingWord(named.words, pattern) ? named : undefined;
};

const newLetter = (found: { letter: string; plain: boolean }): LetterReply =>
  ({ kind: found.plain ? 'answer' : 'ask', letter: found.letter });

const afterYes = (body: string, pending: string): LetterReply => {
  const rest = strip(body, [YES, FRAME, TAIL]);
  return { kind: !rest || namedLetter(rest)?.letter === pending ? 'confirm' : 'again' };
};

const afterNo = (q: KeyedReading, said: string, body: string): LetterReply => {
  const found = oneLetter(q, strip(body, [NO, FRAME, TAIL]));
  // "不是 B" is "not B"; a correction pauses first ("不是，是 P").
  return found && !/^\s*不是\s*[a-z]/i.test(said) ? newLetter(found) : { kind: 'reopen' };
};

const keyAccepts = (q: KeyedReading, said: string) => {
  const a = assessReadingAnswer(q, said.replace(TRAILING_NAV, ''));
  return a.kind === 'verdict' && a.verdict.right;
};

const unprefixed = (q: KeyedReading, said: string, body: string, pending: string): LetterReply => {
  const rest = strip(body, [FRAME, TAIL]);
  if (namedLetter(rest)?.letter === pending) return { kind: 'confirm' };
  if (keyAccepts(q, said)) return { kind: 'pass' };
  const found = oneLetter(q, rest);
  if (found) return newLetter(found);
  return { kind: NEGATED.test(body) ? 'reopen' : 'again' };
};

// "I mean U" corrects herself; it does not ask what something means.
const asksForHelp = (heard: string) => {
  const said = heard.replace(/\bi meant?\b/gi, ' ');
  return needsHelp(said) || isHelpQuestion(said) || Boolean(extractMeaningWord(said) || extractPronounceWord(said));
};

export const letterReply = (q: KeyedReading, said: string, pending: string): LetterReply => {
  const body = spokenWords(said);
  if (asksForHelp(said)) return { kind: 'pass' };
  if (NAV.test(body)) return { kind: 'skip' };
  if (NO.test(body)) return afterNo(q, said, body);
  if (YES.test(body)) return afterYes(body, pending);
  return unprefixed(q, said, body, pending);
};
