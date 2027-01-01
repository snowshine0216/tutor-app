// "Yes, I ___." is answered by "I can" as much as by the whole sentence, so the answer may not follow the word printed before the blank.
import type { UnderstandItem } from './types';

const BEFORE_BLANK = /([a-z']+)["'“”‘’\s]*_{2,}/i;
const GAP = `["'“”‘’\\s]+`;
// The tutor speaks of itself with the same words: "I can help you", "I can't tell you".
const OWN_WORDS = `(?!['’]t|not\\b|${GAP}(?:help|give|tell|show|explain|only|also|not)\\b)`;

const says = (text: string, before: string, choice: string): boolean =>
  new RegExp(`(?<![a-z])${before}${GAP}${choice}(?![a-z])${OWN_WORDS}`, 'i').test(text);

// Only the word before the blank counts: "an orange" is how anyone speaks of an orange. All choices side by side tell none.
export const completesBlank = (text: string, item: UnderstandItem, answer: string): boolean => {
  const before = item.sentence.match(BEFORE_BLANK)?.[1];
  if (!before || !/^[a-z]+$/i.test(answer)) return false;
  const others = item.options.filter((o) => /^[a-z]+$/i.test(o) && o.toLowerCase() !== answer.toLowerCase());
  return says(text, before, answer) && !others.some((o) => says(text, before, o));
};

// "把开头的 Can 拿回来填进去" and "book 就是书。把它填进回答里" hand her the word with the instruction to write it.
const PUT = '(?:填|放|写|抄|搬|用)(?:进|到|回|在|入|上)';
export const handsOverWord = (text: string, answer: string): boolean => {
  const word = `(?<![a-z])${answer}(?![a-z])`;
  if (!/^[a-z]+(?: [a-z]+)*$/i.test(answer) || !new RegExp(word, 'i').test(text)) return false;
  return new RegExp(`${word}[^。！!？?\\n]{0,10}${PUT}|(?:把(?:它|这个单?词)|记住这个单?词)[^。！!？?\\n]{0,10}${PUT}`, 'i').test(text);
};

// When the answer is printed in the question, "把最前面的那个词抄下来，填进空格" tells it without naming it.
export const tellsToCopy = (text: string, item: UnderstandItem, answer: string): boolean =>
  new RegExp(`(?<![a-z])${answer.replace(/[^a-z ]/gi, '.')}(?![a-z])`, 'i').test(item.sentence) && /[a-z]/i.test(answer)
  && /把[^。！!？?\n]{0,16}(?:词|它|名字|帽子)[^。！!？?\n]{0,6}(?:抄|填)(?:过来|下来|到|进|回|在|入|上)|copy (?:it|that|the (?:first )?word)/i.test(text);
