import { numberReply } from './numbers';
import { spokenNumbers } from './spoken-numbers';
import type { TeachItem } from './types';

const prepare = (text: string) => text.normalize('NFKC').toLowerCase().trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const whole = (text: string, key: string): boolean => {
  const token = escape(prepare(key).replace(/[。.!?！？]+$/, ''));
  if (!token) return false;
  return /^[a-z]/.test(token) ? new RegExp(`\\b${token}\\b`, 'i').test(text) : text.includes(token);
};

const bothNamed = (text: string, item: TeachItem): boolean =>
  (item.options ?? []).filter((option) => whole(text, option)).length >= 2;

const placeOrForm = /第[一二两三四五1-5]个(?![“"「\s]*[\u3400-\u9fff])|后面那个|前面那个|\b(?:the )?(?:first|second|third) (?:one|word|option|choice)\b|\bthe one with s\b/i;
const affirmDeny = /(?:是|为)[^，,。]{1,12}[，,]\s*不是|不是[^，,。]{1,12}[，,]\s*(?:是|为)|\bnot\b.+\b(?:is|are|has|have)\b|\b(?:is|are|has|have)\b.+\bnot\b|,\s*not\s+/i;
const offeredAsChoice = (text: string, item: TeachItem): boolean =>
  /还是|或者|\bor\b|\//i.test(text) && (item.options ?? []).filter((option) => whole(text, option)).length >= 2;
const functionWord = /^(?:am|is|are|was|were|has|have|do|does)$/i;

const askedAsAux = (text: string, key: string): boolean =>
  new RegExp(`^(?:${escape(key)})\\b.+\\?$`, 'i').test(text.trim())
  || new RegExp(`\\b(?:is|are) (?:he|she|tom|it)\\b`, 'i').test(text)
  || new RegExp(`\\b(?:who|what|which)\\b[^?]*\\b${escape(key)}\\b[^?]*\\?`, 'i').test(text);

const chosenOrExample = (text: string, key: string, item: TeachItem): boolean => {
  if (!whole(text, key)) return false;
  if (!functionWord.test(key)) return true;
  if (askedAsAux(text, key) && !new RegExp(`\\b${escape(key)}\\s+(?:goes with|is for)\\b`, 'i').test(text)) return false;
  const token = escape(prepare(key));
  if (new RegExp(`(?:^|[.。!！]\\s*)${token}\\s+(?:goes with|is for)\\b|["“]${token}["”]|\\b${token}\\s+${token}\\b`, 'i').test(text)) return true;
  const blank = prepare(item.question).split(/_{2,}|□/)[1]?.replace(/\s*\([^)]*\)\s*$/, '').replace(/[。.!?！？]+$/g, '').trim() ?? '';
  if (blank && new RegExp(`\\b(?!she\\b)[a-z]+\\s+${token}\\s+${escape(blank)}`, 'i').test(text)) return true;
  const noun = blank.split(/\s+/).filter((word) => word.length > 2 && !/^(the|and|for)$/.test(word)).at(-1) ?? '';
  return Boolean(noun && new RegExp(`\\b(?!she\\b)[a-z]+\\s+${token}\\s+(?:a |an |the )?(?:\\w+\\s+)?${escape(noun)}\\b`, 'i').test(text));
};

const printedSame = (text: string, item: TeachItem): boolean => {
  const key = numberReply(item.correctAnswer);
  if (key === null || !spokenNumbers(item.question).includes(key)) return false;
  if (/答案和减数一样|剩下的和拿走的一样多/.test(text)) return true;
  const pair = text.match(/拿走\s*(\d+).{0,6}留下\s*(\d+)/);
  return Boolean(pair && Number(pair[1]) === key && Number(pair[2]) === key);
};

export const choiceLeak = (text: string, item: TeachItem, childText = ''): boolean => {
  const line = prepare(text);
  if (printedSame(line, item)) return true;
  if (!(item.options?.length)) return false;
  if (placeOrForm.test(line)) return true;
  if ((item.options?.length ?? 0) >= 2 && affirmDeny.test(line)) return true;
  if (bothNamed(line, item)) return !offeredAsChoice(line, item);
  const key = item.correctAnswer;
  const chosen = prepare(childText || item.studentAnswer);
  if (chosen && whole(chosen, key)) return false;
  if (chosen && (item.options ?? []).some((option) => whole(chosen, option) && !whole(chosen, key))
    && chosenOrExample(line, key, item)) return true;
  return chosenOrExample(line, key, item) || (item.acceptedAnswers ?? []).some((answer) => chosenOrExample(line, answer, item));
};
