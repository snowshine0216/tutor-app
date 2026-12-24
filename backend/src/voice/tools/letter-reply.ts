// F03: what her reply means while "Do you mean the letter X?" is open. Pure.
// A right answer is recognised first. Otherwise only a clear yes or clear letters are graded. Anything else asks
// again, and drops the pending letter when it names something else, so a later yes has nothing old to save.
import { agreeing, askedRight, assessReadingAnswer, blankSize, dehesitated, englishPart, extractMeaningWord, extractPronounceWord, fittingWord, hyphenSpaced, judgeReading, lastGate, letterBlank, letterHelp, namedLetters, ohAgreement, paused, spells, spokenWords, TRAILING_NAV, unframed, whichLetters, type KeyedReading } from '@tutor/shared';
import { needsHelp } from '../../brain/reading-intent';

type LetterReply =
  | { kind: 'confirm' | 'again' | 'skip' | 'pass' }
  | { kind: 'reopen'; speak?: string }
  | { kind: 'answer' | 'ask'; letter: string };

const NAV = /^(?:(?:yes|yeah|ok|okay|好的|好|嗯|那|走吧) ?)*(?:(?:go )?next(?: one)?|下一题|换下一题|继续|go on|go to the next one|skip|跳过这题|跳过)(?: ?(?:please|next(?: one)?|下一题))*$/;
const YES = /^(?:(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure)(?![a-z])|是的|对的|对呀|对啊|对|是|嗯+|好的|好呀|好啊|好) ?/;
const NO = /^(?:(?:no|nope|nah)(?![a-z])|不是|不对|不(?![知会懂明太])) ?/;
const NEGATED = /\bnot\b|n't\b|不是|不对/;
const REFUSAL = /(?<![a-z])(?:no|not|never)(?![a-z])|[a-z]+n't|不是|不对|不要/g;
// A reply opening with a real yes is mixed, not a refusal ("嗯" alone is only a hesitation).
const AGREES = /^(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure|是的|对|好)/;
// The answer as the key accepts it, when these words are right on their own.
const accepted = (q: KeyedReading, said: string) => {
  const a = assessReadingAnswer(q, said);
  return a.kind === 'verdict' && a.verdict.right ? a.verdict.answer : undefined;
};

const bare = (q: KeyedReading, text: string, extra: readonly RegExp[] = []) => unframed(text, letterBlank(q), extra);

const named = (q: KeyedReading, text: string) => namedLetters(text, letterBlank(q)!);

// Letters that could be her new answer, when no word among them fits the printed pattern and names another letter.
const fresh = (q: KeyedReading, text: string) => {
  const found = named(q, text);
  return found && !fittingWord(found.words, q.answerSpec, found.letter) ? found : undefined;
};

// The word she spelled may have more letters than the blank takes, so it is compared as she said it (T113).
const repeats = (q: KeyedReading, text: string, pending: string) => spells(letterBlank(q), hyphenSpaced(q, text), pending);

// More letters than the blank takes: she spelled the whole word.
const wholeWord = (q: KeyedReading, pending: string) => pending.length > blankSize(q.answerSpec);

// The question as she answered it: with the whole word asked about, the blank takes the word and not its missing letters.
const askedOf = (q: KeyedReading, pending: string): KeyedReading => {
  const spec = letterBlank(q);
  if (!spec || !wholeWord(q, pending)) return q;
  const accepted = spec.accepted.filter((a) => a.replace(/[^a-z]/gi, '').length >= pending.length);
  return accepted.length ? { ...q, answerSpec: { ...spec, accepted } } : q;
};

const newLetter = (found: { letter: string; plain: boolean }): LetterReply =>
  ({ kind: found.plain ? 'answer' : 'ask', letter: found.letter });

// Only hesitation, framing or the pending letters leave that letter in play. "oh" names the letter O, and the blank's
// whole word is never framing ("right").
const unclear = (q: KeyedReading, said: string, pending: string): LetterReply => {
  const heard = spokenWords(dehesitated(said, letterBlank(q)));
  const words = bare(q, heard, [YES]).match(/[a-z]+(?:['-][a-z]+)*/g);
  // "it is" stays framing where only T113's shorter reading takes "is".
  const spec = q.answerSpec?.kind === 'english-fill' && q.answerSpec.before?.kind === 'english-fill' ? q.answerSpec.before : q.answerSpec;
  const keys = spec?.kind === 'english-fill' ? spec.accepted : [];
  const whole = heard.split(' ').some((w) => w.length > blankSize(q.answerSpec) && keys.includes(w));
  const other = whole || (words && named(q, words.join(' '))?.letter !== pending);
  return other ? { kind: 'reopen', speak: whichLetters(q.answerSpec).prompt } : { kind: 'again' };
};

const afterYes = (q: KeyedReading, body: string, pending: string): LetterReply => {
  const rest = bare(q, body, [YES]);
  const right = accepted(q, rest);
  if (right) return { kind: 'answer', letter: right };
  // Letters she names after a yes ("yes, pea") are asked about, right or not.
  const found = fresh(q, rest);
  if (found && !found.plain && found.letter !== pending) return newLetter(found);
  return !rest || named(q, rest)?.letter === pending ? { kind: 'confirm' } : unclear(q, rest, pending);
};

// A refusal anywhere beside the letters asked about ("B, no", "oh no, B") takes them back.
const takesBack = (q: KeyedReading, body: string, pending: string) => {
  const rest = body.replace(REFUSAL, ' ').replace(/\s+/g, ' ').trim();
  return !AGREES.test(body) && rest !== body && named(q, bare(q, rest, [YES]))?.letter === pending;
};

// The spelled word said again: a yes to it, a refusal beside a no, and asked again with a question mark. This comes before
// the check for help, because "why" is the letter Y here.
const spelledAgain = (q: KeyedReading, said: string, body: string, pending: string): LetterReply | undefined => {
  const rest = body.replace(REFUSAL, ' ').replace(NO, '').replace(/\s+/g, ' ').trim();
  const refused = rest !== body && !AGREES.test(body) && repeats(q, rest, pending);
  // Right on its own ("U S", "no, S E"), it is recorded as before T113.
  if (!(refused || repeats(q, body, pending)) || accepted(q, said) || accepted(q, bare(q, body, [NO]))) return undefined;
  if (refused) return { kind: 'reopen' };
  return { kind: /[?？吗]/.test(said) ? 'again' : 'confirm' };
};

// What she just refused is never her answer.
const afterNo = (q: KeyedReading, said: string, body: string, pending: string): LetterReply => {
  // "不是 B" is "not B"; a correction pauses first ("不是，是 P").
  if (/^\s*不是\s*[a-z]/i.test(said)) return { kind: 'reopen' };
  const rest = bare(q, body, [NO]);
  const right = accepted(q, rest);
  if (right) return { kind: 'answer', letter: right };
  const found = fresh(q, rest);
  return found && found.letter !== pending ? newLetter(found) : { kind: 'reopen' };
};

const unprefixed = (q: KeyedReading, body: string, pending: string): LetterReply => {
  const rest = bare(q, body);
  const right = accepted(q, rest);
  if (right) return { kind: 'answer', letter: right };
  if (named(q, rest)?.letter === pending) return { kind: 'confirm' };
  const found = fresh(q, rest);
  if (found) return newLetter(found);
  return NEGATED.test(body) ? { kind: 'reopen' } : unclear(q, body, pending);
};

// A Chinese "not" or "wrong" ("B 错了", "别填 B") takes the letter back; "没错" means right.
const ZH_NEGATOR = /不|别|错(?<!没错)|没(?!错)/;

// A question, or Chinese that is not agreement, is unclear. With agreeing Chinese only the English is her answer,
// judged here; nothing comes back for a reply to judge as it stands.
const mixedReply = (q: KeyedReading, said: string, pending: string): LetterReply | undefined => {
  const english = englishPart(said);
  if (!agreeing(said)) return ZH_NEGATOR.test(said) ? { kind: 'reopen' } : unclear(q, english ?? said, pending);
  return english ? reply(q, english, pending) : undefined;
};

// "I mean U" corrects herself; it does not ask what something means.
export const asksForHelp = (q: KeyedReading, heard: string) => {
  const said = heard.replace(/\bi meant?\b/gi, ' ');
  return needsHelp(said) || letterHelp(letterBlank(q), said) || Boolean(extractMeaningWord(said) || extractPronounceWord(said));
};

const ohReply = (q: KeyedReading, said: string): LetterReply | undefined => {
  const oh = ohAgreement(letterBlank(q), said);
  return oh && { kind: oh === 'yes' ? 'confirm' : 'again' };
};

const reply = (q: KeyedReading, said: string, pending: string): LetterReply => {
  const heard = paused(said);
  const body = spokenWords(heard);
  const spelled = spelledAgain(q, said, body, pending);
  if (spelled) return spelled;
  if (asksForHelp(q, said)) return { kind: 'pass' };
  if (NAV.test(body)) return { kind: 'skip' };
  const oh = pending.includes('o') ? undefined : ohReply(q, said); // with O asked about, as before
  if (oh) return oh;
  if (accepted(q, said)) return { kind: 'pass' };
  if (takesBack(q, body, pending)) return { kind: 'reopen' };
  if (NO.test(body)) return afterNo(q, heard, body, pending);
  const mixed = mixedReply(q, heard, pending);
  if (mixed) return mixed;
  if (YES.test(body)) return afterYes(q, body, pending);
  return unprefixed(q, body, pending);
};

// The last gate: letters that are neither right nor as many as the blank takes are never asked about or graded.
const gated = (q: KeyedReading, said: string, r: LetterReply): LetterReply => {
  if ((r.kind !== 'answer' && r.kind !== 'ask') || judgeReading(q, r.letter)?.right) return r;
  const a = lastGate(letterBlank(q), said, { kind: 'confirm', candidate: r.letter, reason: 'uncertain', letter: true });
  return a.kind === 'retry' ? { kind: 'reopen', speak: a.prompt } : r;
};

// While a whole word she spelled is asked about, a reply that is no answer to that is right, or she is asked which
// letters are missing: "why" or "yes, oh" there is no new wrong letter (T113).
const besideWord = (q: KeyedReading, said: string, pending: string, r: LetterReply): LetterReply => {
  if (r.kind !== 'answer' && r.kind !== 'ask' && r.kind !== 'reopen') return r;
  if (accepted(q, said)) return { kind: 'pass' }; // "no, py"
  const missing = reply(q, said, pending); // the missing letters alone ("no, U")
  if ((missing.kind === 'answer' || missing.kind === 'ask') && judgeReading(q, missing.letter)?.right) return missing;
  const a = said.replace(REFUSAL, ' ') === said ? assessReadingAnswer(q, said.replace(TRAILING_NAV, '')) : undefined;
  if (a?.kind === 'verdict' ? a.verdict.right : a?.kind === 'confirm' && judgeReading(q, a.candidate)?.right) return { kind: 'pass' };
  return r.kind === 'reopen' ? r : { kind: 'reopen', speak: whichLetters(q.answerSpec).prompt };
};

// Small talk that also names letters (Y, "I C", "U R"). Beside a right letter it is no new wrong one (T113). "oh" stays O (T110).
const SMALL_TALK = /^(?:(?:yes|yeah|ok|okay|oh) )*(?:why|i see|(?:you are|you're)(?: right)?)$/;
const smallTalk = (q: KeyedReading, said: string, r: LetterReply, pending: string) => (r.kind === 'answer' || r.kind === 'ask' || r.kind === 'reopen')
  && SMALL_TALK.test(spokenWords(said)) && Boolean(judgeReading(q, pending)?.right);

// The letter reading comes first. Where it would record nothing right, words main asks back and then accepts are
// asked back the same way, so only what she said is ever recorded.
export function letterReply(q: KeyedReading, heard: string, pending: string): LetterReply {
  const said = hyphenSpaced(q, heard);
  const asked = askedOf(q, pending);
  // "Oh, yes!" beside "D, O, G" names no O, unless O is what is missing.
  const r = (asked !== q && ohReply(q, said)) || gated(asked, said, reply(asked, said, pending));
  const letter = r.kind === 'confirm' ? pending : r.kind === 'answer' || r.kind === 'ask' ? r.letter : undefined;
  const stands = r.kind === 'skip' || (letter !== undefined && judgeReading(q, letter)?.right);
  const settled = repeats(q, said, pending); // as spelledAgain read it
  if (stands || settled) return r;
  if (askedRight(q, said.replace(TRAILING_NAV, ''))) return { kind: 'pass' }; // as main, before "next"
  if (smallTalk(q, said, r, pending)) return { kind: 'again' };
  return wholeWord(q, pending) ? besideWord(q, said, pending, r) : r;
}
