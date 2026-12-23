// F03: a reply that mixes Chinese with English. Only its English can be her answer, and only plain agreement
// around it lets that English stand. Pure.
import { paused, type MissingLetters } from './letter-clean';
import { whichLetters } from './letter-name';
import type { ReadingAnswerAssessment } from './reading-check';

// The checker takes the whole letter reading from here.
export { letterBlank, ohAgreement, unhesitated } from './letter-clean';
export { afterLead, heardLetter, lastGate, letterHelp, letterNamed, misheard, uncertainFill } from './letter-name';

// A closed list: any wording not on it is unclear, so new wording falls on the safe side.
const AGREEING = /^(?:是的|是|对的|对|嗯|呃|哦|就是|应该是|我说的是|我是说|我说|没错|好的|好|字母|填|喵老师|老师|那个|我觉得|我想是|我选|答案是|应该填|填的是|这个是)*[啊呀吧]*$/;
// 吧 right after 对, 是 or 好 is a tag question; any other final 吧 stays agreement.
const ASKS = /[?？]|吗|[对是好]吧/;

/** Nothing but agreeing or framing Chinese around her English, and no question. */
export const agreeing = (said: string) =>
  !ASKS.test(said) && (said.match(/\p{Script=Han}+/gu) ?? []).every((run) => AGREEING.test(run));

/** The English words of a reply that mixes them with Chinese; nothing for a reply in one language. */
export const englishPart = (said: string) =>
  (/\p{Script=Han}/u.test(said) ? paused(said).match(/[a-z]+(?:['’-][a-z]+)*/gi)?.join(' ') : undefined);

// The words that would stand from the English of a mixed reply: right, letters to ask about, or the single plain
// letter the checker already reads in the whole reply.
const keeps = (part: ReadingAnswerAssessment, found: string | null, said: string) => {
  if (part.kind === 'confirm') return Boolean(part.letter) && agreeing(said);
  if (part.kind !== 'verdict') return false;
  const { right, answer } = part.verdict;
  return right || (answer.length === 1 && answer.toLowerCase() === found?.toLowerCase());
};

/** In a missing-letters blank the Chinese in a mixed reply is never part of her answer: the English is judged alone.
 *  Nothing for a reply in one language. */
export const mixedReading = (spec: MissingLetters | undefined, said: string, found: string | null,
  judge: (english: string) => ReadingAnswerAssessment): ReadingAnswerAssessment | undefined => {
  const english = englishPart(said);
  if (!spec || !english) return undefined;
  const part = judge(english);
  return keeps(part, found, said) ? part : whichLetters(spec);
};
