// F03: what her reply means while "Do you mean the letter X?" is open. Pure.
// Only a clear yes or a clear new letter is graded; anything doubtful saves nothing.
import { assessReadingAnswer, extractMeaningWord, extractPronounceWord, isHelpQuestion, letterNamed, type KeyedReading } from '@tutor/shared';
import { needsHelp } from '../../brain/reading-intent';

type LetterReply =
  | { kind: 'confirm' | 'again' | 'reopen' | 'skip' | 'pass' }
  | { kind: 'answer' | 'ask'; letter: string };

const FILLER = /^(?:um+|uh+|hmm+|er)(?![a-z]) ?/;
const NAV = /^(?:(?:yes|yeah|ok|okay|好的|好|嗯|那|走吧) ?)*(?:next(?: one)?|下一题|换下一题|继续|go on|go to the next one|skip|跳过这题|跳过)(?: ?(?:please|next(?: one)?|下一题))*$/;
const YES = /^(?:(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure)(?![a-z])|是的|对的|对呀|对啊|对|是|嗯+|好的|好呀|好啊|好) ?/;
const NO = /^(?:(?:no|nope|nah)(?![a-z])|不是|不对|不(?![知会懂明太])) ?/;
// Words around a letter that add nothing to it ("it's U", "I mean U", "yes I do", "a U").
const FRAME = /^(?:(?:i mean|i meant|i said|i think|i do|i did|it is|it's|it was|that is right|that's right|that is|that's|the letter is|the letter|letter|correct|right|please|thank you|thanks)(?![a-z])|(?:a|the) (?=[a-z]+$)|我说的是|我是说|字母|是) ?/;
// Said alone these are no answer, though any other single word is one.
const NOISE = /^(?:what|huh|pardon|maybe|stop|mm-hmm|mhm)$/;
const TAIL = / ?(?:(?<![a-z])(?:please|thank you|thanks|yes|yeah)|对|呀|啊|吧|哦)$/;
const NEGATED = /\bnot\b|n't\b|不是|不对/;
const TRAILING_NAV = /(?:[，,\s]+|\b)(?:下一题|跳过|next one|next)[.!。！？\s]*$/i;

const clean = (said: string) => said.toLowerCase().replace(/’/g, "'").replace(/[.,!?;:，。！？、；：“”"]+/g, ' ')
  .replace(/\s+/g, ' ').trim().replace(FILLER, '');

const strip = (text: string, patterns: readonly RegExp[]): string => {
  const next = patterns.reduce((t, re) => t.replace(re, ''), text);
  return next === text ? text : strip(next, patterns);
};

// The one letter the words stand for ("u", "u u", "you you"); plain when no letter name was needed.
const oneLetter = (text: string) => {
  const words = text.split(' ');
  const letters = new Set(words.map((w) => (/^[a-z]$/.test(w) ? w : letterNamed(w))));
  const [letter] = letters;
  return letters.size === 1 && letter ? { letter, plain: words.every((w) => w.length === 1) } : undefined;
};

const newLetter = (found: { letter: string; plain: boolean }): LetterReply =>
  ({ kind: found.plain ? 'answer' : 'ask', letter: found.letter });

const afterYes = (body: string, pending: string): LetterReply => {
  const rest = strip(body, [YES, FRAME, TAIL]);
  return { kind: !rest || oneLetter(rest)?.letter === pending ? 'confirm' : 'again' };
};

const afterNo = (said: string, body: string): LetterReply => {
  const found = oneLetter(strip(body, [NO, FRAME, TAIL]));
  // "不是 B" is "not B"; a correction pauses first ("不是，是 P").
  return found && !/^\s*不是\s*[a-z]/i.test(said) ? newLetter(found) : { kind: 'reopen' };
};

// Free text that would itself become a "Did you say …?" candidate, so a later yes would save it.
const isLoose = (q: KeyedReading, said: string) => {
  const a = assessReadingAnswer(q, said.replace(TRAILING_NAV, ''));
  return a.kind === 'confirm' && a.reason === 'uncertain' && !a.letter && /[\s,，]/.test(a.candidate.trim());
};

const unprefixed = (q: KeyedReading, said: string, body: string, pending: string): LetterReply => {
  const rest = strip(body, [FRAME, TAIL]);
  const found = oneLetter(rest);
  if (found?.letter === pending) return { kind: 'confirm' };
  if (found && rest !== body) return newLetter(found);
  if (NEGATED.test(body)) return { kind: 'reopen' };
  return { kind: !rest || NOISE.test(body) || isLoose(q, said) ? 'again' : 'pass' };
};

// "I mean U" corrects herself; it does not ask what something means.
const asksForHelp = (heard: string) => {
  const said = heard.replace(/\bi meant?\b/gi, ' ');
  return needsHelp(said) || isHelpQuestion(said) || Boolean(extractMeaningWord(said) || extractPronounceWord(said));
};

export const letterReply = (q: KeyedReading, said: string, pending: string): LetterReply => {
  const body = clean(said);
  if (asksForHelp(said)) return { kind: 'pass' };
  if (NAV.test(body)) return { kind: 'skip' };
  if (NO.test(body)) return afterNo(said, body);
  if (YES.test(body)) return afterYes(body, pending);
  return unprefixed(q, said, body, pending);
};
