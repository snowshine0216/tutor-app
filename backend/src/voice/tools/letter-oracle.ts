// F03 invariants: may this saved answer be her mistake? Judged from the pieces she said, never from the app's reading.
import { BLANKS, type Talk, type Token } from './letter-random';

type Heard = { atOnce: string[]; byYes: string[]; asked: string; rightAtOnce: string[]; mainRight: boolean; savedRight: boolean };

const isA = (t: Token) => Boolean(t.loose) && t.text.toLowerCase() === 'a';
const lettersIn = (tokens: readonly Token[]) => tokens.filter((t) => t.kind === 'letter' || (t.kind === 'article' && t.letter));

// The ways her letters can be heard: an "a" may be an article, and a first "oh" may be hesitation.
const readings = (tokens: readonly Token[]) => {
  const said = lettersIn(tokens);
  const leading = said[0] && isA(said[0]) ? said.slice(1) : said;
  return [said, leading, said.filter((t) => !isA(t))].map((all) => all.map((t) => t.letter!))
    .flatMap((all) => (all.length > 1 && all[0] === 'o' ? [all, all.slice(1)] : [all]));
};

/** She named exactly these letters. Where one is missing, saying it twice still names it. */
const named = (tokens: readonly Token[], letters: string, size: number) => readings(tokens).some((said) =>
  (size > 1 ? said.join('') === letters : said.length > 0 && said.every((l) => l === letters)));

// Refused: "not" or "不是" right before those letters with no pause ("no B" and "不对 B" correct to B), or any refusal while they are the ones asked about.
const refused = (tokens: readonly Token[], letters: string, pending: string) => {
  const direct = tokens.some((t, i) => /^(?:not|不是)$/.test(t.text) && t.loose && tokens[i + 1]?.letter === letters[0]);
  return direct || (letters === pending && tokens.some((t) => t.kind === 'refusal'));
};

// "right" is also how she says yes.
const namedNothing = (tokens: readonly Token[]) => !tokens.some((t) => t.kind === 'letter' || (t.kind === 'word' && t.text !== 'right'));

// A wrong whole word she said is graded as a word; that rule is a later task.
const saidWord = (tokens: readonly Token[], answer: string) => {
  const word = answer.replace(/[^a-z]+$/, '');
  return word.length > 1 && tokens.some((t) => t.text.toLowerCase() === word);
};

// The app moving on: it asks which letter, asks for an answer again, or reads another question.
const MOVED_ON = /Which letters? (?:is|are) missing|Okay\. Which letters? go(?:es)? in the blanks?|Okay, what is your answer|好的，那你的答案是什么|Question \d/;
const ASKED = /(?:The blanks? (?:is|are) the letters? |Do you mean the letters? |问：(?:The blanks? (?:is|are) the letters? |Do you mean the letters? ))\\?"([A-Z, ]+)\\?"/;

/** The letters a later "yes" may agree to, after the app said or returned this. */
export const askedAfter = (asked: string, output: string) =>
  ASKED.exec(output)?.[1]?.replace(/, /g, '').toLowerCase() ?? (MOVED_ON.test(output) ? '' : asked);

// 啊, 额 or 哦 after a pause, among only 嗯 and hesitations, is one more hesitation.
const aside = (reply: readonly Token[]) => reply.every((t) => t.text === '嗯' || t.kind === 'hesitation' || t.kind === 'particle')
  && reply.slice(1).some((t) => t.kind === 'particle');

// Hesitation is never a yes, and nothing is graded wrong at once beside it: the tutor asks.
const hesitations = (reply: readonly Token[], word: string, { atOnce, rightAtOnce }: Heard) => {
  if (!reply.some((t) => t.kind === 'hesitation') && !aside(reply)) return [];
  // Saying the blank's own word ("right" may be it) is an answer, not a yes.
  const silent = !lettersIn(reply).length && !reply.some((t) => t.text === word || t.kind === 'word');
  return [...atOnce, ...(silent ? rightAtOnce : [])];
};

const OH = /^oh?(?![a-z])/i;

// Only "oh" and agreement, the agreement after the "oh": a yes to what was asked, naming no O. Not where O is the
// key or the letter asked about.
const agreeingOh = (reply: readonly Token[], key: string, pending: string) => {
  const oh = reply.findIndex((t) => OH.test(t.text));
  // An agreement token after the "oh", or one that holds both ("oh yes").
  const agrees = (t: Token, i: number) => t.kind === 'yes' && (i > oh || t.text.replace(OH, '') !== t.text);
  return !`${key}${pending}`.includes('o') && oh >= 0 && reply.every((t) => t.kind === 'yes' || OH.test(t.text))
    && reply.some((t, i) => i >= oh && agrees(t, i));
};

/** The saved letter mistakes she did not make (`pending` is what the opener left asked), and whether an answer
 *  main's reading grades right was lost. */
export const violations = ({ blank, opener, reply: said }: Talk, pending: string, heard: Heard) => {
  // Where O is the key or was asked about, the "oh" of "oh yeah" may be her letter.
  const hearsO = `${BLANKS[blank]!.key}${pending}`.includes('o');
  const reply = said.flatMap((t): Token[] => (hearsO && t.kind === 'yes' && OH.test(t.text) ? [{ text: 'oh', kind: 'letter', letter: 'o' }, t] : [t]));
  const size = BLANKS[blank]!.key.length;
  const wrong = (answer: string) => !saidWord([...opener, ...reply], answer);
  const may = (x: string) => x.length === size && named(reply, x, size) && !refused(reply, x, pending);
  const agreed = (x: string) => x.length === size && x === heard.asked && !refused(reply, x, pending)
    && (namedNothing(reply) || named(reply, x, size));
  // Her reply was itself the yes to the letters already asked about.
  const yes = (x: string) => x === pending && reply.some((t) => t.kind === 'yes' || t.text === 'right') && namedNothing(reply) && !refused(reply, x, pending);
  // The only mistake such a reply, or the yes after it, may store is the one already asked about.
  if (agreeingOh(reply, BLANKS[blank]!.key, pending)) {
    return { mistakes: [...heard.atOnce, ...heard.byYes].filter((x) => x !== pending), lost: heard.mainRight && !heard.savedRight };
  }
  const mistakes = [...heard.atOnce.filter((x) => wrong(x) && !may(x) && !yes(x)), ...heard.byYes.filter((x) => wrong(x) && !agreed(x)),
    ...hesitations(reply, BLANKS[blank]!.word, heard)];
  return { mistakes, lost: heard.mainRight && !heard.savedRight };
};
