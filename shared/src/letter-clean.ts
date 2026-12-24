// F03: the one place a reply to a missing-letter blank is cleaned, and the one list of framing words. Pure.
import type { KeyedReading, ReadingAnswerSpec } from './reading-check';

export type MissingLetters = Extract<ReadingAnswerSpec, { kind: 'english-fill' }>;

// Only what touches the blank decides. A letter joined to one or two underscores ("a_", "I_") is part of the word;
// a spaced I or a in a sentence, or one joined to three or more ("I____ a girl."), is a word of its own.
const ONLY_I_OR_A = /^_*[ia](?:_*[ia])?_*$/i; // the mask prints nothing else; the pattern drops the sentence's spaces
const TWO_TOUCH = /_[ia]{2}|[ia]{2}_/i;
const JOINED = /(?<![a-z])[ia]_{1,2}(?!_)|(?<!_)_{1,2}[ia](?![a-z])/i;
const BOTH_SIDES = /(?<![a-z])(?:i\s*_{2,}\s*a|a\s*_{2,}\s*i)(?![a-z])/i;
// A word follows the blank, I and a stand on both sides of it, or a long blank has a word anywhere beside it.
const inSentence = (sentence: string) => {
  const part = sentence.split(/[.?!:;。！？：；]/).find((s) => s.includes('_')) ?? '';
  return /[a-z]{2,}/i.test(part.slice(part.indexOf('_'))) || BOTH_SIDES.test(part) || (/___/.test(part) && /[a-z]{2,}/i.test(part));
};

/** The spec of a blank that really misses letters of a word; every letter rule starts here. */
export const letterBlank = (q: KeyedReading): MissingLetters | undefined => {
  const spec = q.answerSpec;
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return undefined;
  const sentence = q.sentence ?? '';
  const beside = ONLY_I_OR_A.test(spec.pattern ?? '') && !TWO_TOUCH.test(sentence) && !JOINED.test(sentence);
  return beside && inSentence(sentence) ? undefined : spec;
};

const LETTER_NAMES = new Map([
  ['pea', 'p'], ['pee', 'p'], ['bee', 'b'], ['bea', 'b'], ['see', 'c'], ['sea', 'c'], ['tea', 't'], ['tee', 't'],
  ['jay', 'j'], ['kay', 'k'], ['queue', 'q'], ['cue', 'q'], ['why', 'y'], ['eye', 'i'], ['oh', 'o'], ['you', 'u'], ['are', 'r'], ['be', 'b'],
  ['dee', 'd'], ['gee', 'g'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['ar', 'r'], ['ess', 's'], ['ex', 'x'], ['eff', 'f'],
  ['vee', 'v'], ['zee', 'z'], ['zed', 'z'], ['aitch', 'h'], ['double-u', 'w'], ['ay', 'a'],
  ['el', 'l'], ['ef', 'f'], ['es', 's'], ['cee', 'c'], ['ee', 'e'], ['wy', 'y'],
]);

/** A short letter name known since T113, beside other words ("um, el", "是 ef"): only a right answer is read out of it. */
export const shortNamed = (said: string) => {
  const rest = said.replace(/(?<![a-z'])(?:el|ef|es|cee|ee|wy)(?![a-z'])/i, '');
  return rest !== said && /\p{L}/u.test(rest);
};

export const letterOf = (word: string) => (/^[a-z]$/.test(word) ? word : LETTER_NAMES.get(word));
export const nameOf = (word: string) => LETTER_NAMES.get(word);

// A pause is punctuation or Chinese; "the" after it does not close it.
const AFTER_PAUSE = /(?<![a-z'])a(?=\s*(?:[,，.。;；:：!！?？、…\p{Script=Han}]\s*)+(?:the(?![a-z])[\s,，.。!！?？]*)*([a-z-]+))/giu;

/** "a" with a pause before another letter is no article: it is written as A's name, so both letters count. */
export const paused = (said: string) => said.replace(AFTER_PAUSE, (a: string, next: string) => (letterOf(next.toLowerCase()) ? 'ay' : a));

const keysOf = (spec: MissingLetters | undefined) => spec?.accepted.map((a) => a.toLowerCase()) ?? [];

const HESITATION = /(?<![a-z'-])(?:u+m+|u+h+|e+r+m*|h+m+|m{2,}|m+-?h+m*|a+h+|huh)(?![a-z'-])|呃+/gi;

// Speech recognition may split a word so that a piece sounds like one ("sunflow er", "si st er"): the key accepts
// it with the pieces beside it, so it is no hesitation.
const partOfKey = (keys: readonly string[], sound: string, before: string, after: string) => {
  const left = (/(?:[a-z]+[\s-]+)*[a-z]*[\s-]*$/i.exec(before)?.[0] ?? '').split(/[\s-]+/).filter(Boolean);
  const right = (/^[\s-]*(?:[a-z]+[\s-]*)*/i.exec(after)?.[0] ?? '').split(/[\s-]+/).filter(Boolean);
  const lefts = [...left.map((_, i) => left.slice(i).join('')), ''];
  const rights = ['', ...right.map((_, i) => right.slice(0, i + 1).join(''))];
  return lefts.some((l) => rights.some((r) => keys.includes((l + sound + r).toLowerCase())));
};

/** The reply without hesitations anywhere in it; a word the key accepts, whole or in pieces, is never one. */
export const dehesitated = (said: string, spec?: MissingLetters) => {
  const keys = keysOf(spec);
  const rest = said.replace(HESITATION, (sound: string, at: number) =>
    (partOfKey(keys, sound, said.slice(0, at), said.slice(at + sound.length)) ? sound : ' '));
  if (rest === said) return said;
  return rest.replace(/\s+/g, ' ').replace(/ (?=[,，.。!！?？])/g, '')
    .replace(/[,，、…]+(?=[,，、.。!！?？]|$)/g, '').replace(/^[\s,，、.。!！?？…]+/, '').trim();
};

// "嗯，啊": 啊, 额 or 哦 after a pause, with only 嗯 or hesitations around it. Joined ("对啊", "嗯啊") it is a particle.
const FILLING = new RegExp(`^(?:嗯+|啊+|额+|哦+|${HESITATION.source})$`, 'i');
const trailsOff = (said: string) => {
  const parts = said.split(/[^\p{L}-]+/u).filter(Boolean);
  return parts.every((part) => FILLING.test(part)) && parts.slice(1).some((part) => /^(?:啊+|额+|哦+)$/.test(part));
};

/** Whether she hesitated in this reply. Taking that out may make it right, never a yes or a wrong grade at once. */
export const hesitates = (said: string, spec: MissingLetters | undefined) => Boolean(spec) && (dehesitated(said, spec) !== said || trailsOff(said));

/** As dehesitated, but a reply that was only hesitating stays as said; other blanks are left alone. */
export const unhesitated = (said: string, spec: MissingLetters | undefined) => {
  if (!spec) return said;
  const rest = dehesitated(said, spec);
  return /[a-z\p{Script=Han}]/iu.test(rest) ? rest : said;
};

/** "good-bye" read as "good bye" where it spells the right word, as the key or the print has it ("x-ray").
 *  Single letters ("g-o-o-d") are spelling, not a word; letter names ("see-ay-tea") come apart (T113). */
export const hyphenSpaced = (q: KeyedReading, said: string) => {
  const spec = letterBlank(q);
  if (!spec) return said;
  const printed = (q.sentence ?? '').split(/\s+/).filter((w) => w.includes('-') && w.includes('_'))
    .map((w) => w.replace(/_+/, spec.answer));
  const words = new Set([...spec.accepted, ...printed].map((w) => w.toLowerCase().replace(/[^a-z]/g, '')));
  return said.replace(/[a-z]+(?:-[a-z]+)+/gi, (heard) => {
    const parts = heard.split('-');
    const named = parts.map((p) => letterOf(p.toLowerCase()) ?? '?').join('');
    return parts.some((p) => p.length > 1) && (words.has(parts.join('').toLowerCase()) || words.has(named)) ? parts.join(' ') : heard;
  });
};

/** How many letters the blank takes, from its accepted answers; 1 outside missing-letter blanks. */
export const blankSize = (spec: ReadingAnswerSpec | undefined) => (spec?.kind === 'english-fill' && spec.mode === 'missing-letters'
  ? Math.min(...spec.accepted.map((a) => a.replace(/[^a-z]/gi, '').length)) : 1);

// How many letters the blank takes comes from the pattern and the accepted forms, not from the underscores.
export const fillsGap = (spec: ReadingAnswerSpec | undefined) => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters' || !spec.pattern) return undefined;
  const shape = new RegExp(`^${spec.pattern.toLowerCase().replace(/_+/g, '[a-z]+')}$`);
  const printed = spec.pattern.replace(/_/g, '').length;
  const gaps = spec.accepted.map((form) => form.toLowerCase().replace(/[^a-z]/g, ''))
    .map((form) => (shape.test(form) ? form.length - printed : form.length));
  return (word: string) => shape.test(word) && gaps.includes(word.length - printed);
};

/** The heard word that fits the printed blank, so it stays a word, unless it `names` just what the blank takes (T113):
 *  "ell" fits the "_ l" of "a _ l", and is its missing letter. */
export const fittingWord = (words: readonly string[], spec: ReadingAnswerSpec | undefined, names?: string) => {
  const fills = names && spec?.kind === 'english-fill' && spec.accepted.includes(names) ? undefined : fillsGap(spec);
  return fills && words.find((w) => w.length > 1 && fills(w));
};

// The checker's framing words; the letter lists add to them, so nothing is stripped by one reader and not the other.
const ZH_LEAD = ['喵老师', '老师', '嗯+', '哦+', '啊+', '那个', '我觉得', '我觉着', '我想', '应该', '可能', '答案', '这里', '这个空',
  '这个单词', '这个', '这题', '可以', '我选', '我填', '我写', '选', '填', '写', '缺', '少了', '是', '字母', '单词'];
const ZH_TAIL = ['对吗', '对不对', '对吧', '行吗', '可以吗', '好吗', '吗', '吧', '呀', '呢', '啊', '哦', '了', '[？?。！!]'];
const EN_LEAD = ["i think it'?s", 'i think', 'is it', 'is the answer', 'my answer is', 'the answer is', 'it is', "it'?s",
  'should it be', 'the letter', 'letter'];
const EN_TAIL = ['right', 'correct', 'is that right', 'is it right', 'please'];

export const CHECKER_FRAMES = [
  new RegExp(`^(?:(?:${ZH_LEAD.join('|')})[，,、\\s]*)+`, 'g'),
  new RegExp(`(?:[，,、\\s]*(?:${ZH_TAIL.join('|')}))+$`, 'g'),
  new RegExp(`^(?:(?:${EN_LEAD.join('|')})\\s+)+`, 'i'),
  new RegExp(`(?:[,\\s]+(?:${EN_TAIL.join('|')})\\??)+$`, 'i'),
] as const;

const longestFirst = (words: readonly string[]) => [...words].sort((a, b) => b.length - a.length).join('|');

const LEAD_EN = longestFirst([...EN_LEAD, 'i mean', 'i meant', 'i said', 'i do', 'i did', 'it was', 'that is right', "that's right",
  'that is', "that's", 'the letters are', 'the letters', 'letters', 'the letter is', 'a letter', 'correct', 'right', 'please',
  'thank you', 'thanks']);
const TAIL_EN = longestFirst([...EN_TAIL, 'thank you', 'thanks', 'yes', 'yeah']);
const LEAD = new RegExp(`^(?:(?:${LEAD_EN})(?![a-z])|${longestFirst([...ZH_LEAD, '我说的是', '我是说'])})[\\s,，、]*`, 'i');
const TAIL = new RegExp(`[\\s,，、]*(?:(?<![a-z])(?:${TAIL_EN})|${longestFirst([...ZH_TAIL, '对'])})\\.*$`, 'i');
export const FRAMES = [LEAD, TAIL, /^oh (?=.)/] as const;

// Words to us or about her answer, never the answer itself.
const NOT_ANSWER = /^(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure|no|nope|not|right|correct|please|thanks|next|letters?)$/i;

// "Oh, yes!" agrees; the "oh" is not the letter O. Every word is "oh" (or "o"), an agreement or "please".
const AGREE = "(?:yes|yeah|yea|yep|yup|ya|okay|ok|sure|right|correct|that'?s (?:right|correct)|that is (?:right|correct)|对的?|是的?|好的?|没错|嗯+)(?![a-z])";
const OH = 'oh?(?![a-z])';
const ONLY_AGREEING = new RegExp(`^(?:(?:${OH}|${AGREE}|please(?![a-z])|[呀啊])\\s*)+$`);
// The agreement comes after the "oh"; "yes, oh" alone may be naming the letter.
const OH_THEN_AGREE = new RegExp(`(?<![a-z])${OH}.*(?<![a-z])${AGREE}`);

// O is one of the letters this blank takes, so her "oh" may be answering.
const takesO = (spec: MissingLetters) => keysOf(spec).some((k) => k.replace(/[^a-z]/g, '').length === blankSize(spec) && k.includes('o'));

/** Her agreement after "oh": a yes to the letters asked about, never a new O. With a question mark
 *  it only asks. Not read where O is in the answer, or one of the words is the blank's own. */
export const ohAgreement = (spec: MissingLetters | undefined, said: string): 'yes' | 'asking' | undefined => {
  if (!spec || takesO(spec)) return undefined;
  const words = said.toLowerCase().replace(/’/g, "'").replace(/[\s.,!?;:~，。！？、；：…～]+/g, ' ').trim();
  const agrees = ONLY_AGREEING.test(words) && OH_THEN_AGREE.test(words);
  if (!agrees || words.split(' ').some((w) => keysOf(spec).includes(w))) return undefined;
  // Where the blank's word agrees too ("yes", "okay"), her next one may be the answer: keep asking.
  return /[?？]/.test(said) || keysOf(spec).some((k) => ONLY_AGREEING.test(k)) ? 'asking' : 'yes';
};

/** An article comes off only before the one word left, and only when that word could be her answer; "a" with
 *  nothing after it is the letter A. */
const unarticled = (text: string, spec: MissingLetters | undefined) =>
  text.replace(/^(?:a|the)\s+([a-z-]+)$/i, (all, word: string) =>
    (!NOT_ANSWER.test(word) || keysOf(spec).includes(word.toLowerCase()) ? word : all));

const strip = (text: string, patterns: ReadonlyArray<RegExp | ((t: string) => string)>): string => {
  const next = patterns.reduce((t, p) => (typeof p === 'function' ? p(t) : t.replace(p, '')), text);
  return next === text ? text : strip(next, patterns);
};

/** The reply without framing around her answer. Where several letters are missing, "a a" is two, so no article goes. */
export const unframed = (text: string, spec: MissingLetters | undefined, extra: readonly RegExp[] = []) =>
  strip(text, [...extra, LEAD, TAIL, ...(blankSize(spec) > 1 ? [] : [(t: string) => unarticled(t, spec)])]);
