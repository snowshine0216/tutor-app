import { asksQuestion, childText, offTopic } from './child-language';
import { currentPrompt, stepAt } from './engine-state';
import { readChildUtterance } from './parse-child';
import { normalizeNumberNames, numberOccurrences } from './spoken-numbers';
import { NUMBER_TOKEN } from './numbers';
import type { TeachState } from './types';

export const readReply = (state: TeachState, raw: string) => {
  const step = stepAt(state);
  const main = readChildUtterance(raw, step, state.item);
  if (!state.awaitingHint || !step.hintCheck || (main.kind === 'answer' && main.match !== 'wrong')) return main;
  const hint = readChildUtterance(raw, { ...step, question: step.hint, questionZh: step.hintZh, check: step.hintCheck }, state.item);
  if (hint.kind === 'answer') return hint.match === 'step' ? { ...hint, match: 'hint' as const } : hint;
  return main.kind === 'answer' ? main : hint;
};

export const unclearReplyQuestion = (state: TeachState, text: string): string | null =>
  state.status === 'active' && !state.inClosing && !state.awaitingHow && text.trim() && text.length <= 180 &&
  readReply(state, text).kind === 'unclear' ? currentPrompt(state) : null;

const conflict = /不|没|无|非|错|改|或者|还是|而是|重来|算了|另一个|重新|更正|\b(?:no|not|never|or|nor|instead|rather|actually|except|sorry|wrong|without|neither|correction)\b|n['’]t/i;
const otherNumber = new RegExp(`${NUMBER_TOKEN}|[万亿兆廿卅○〇壹贰叁肆伍陆柒捌玖拾佰仟]|\\b(?:hundreds?|thousands?|millions?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\\b`, 'iu');
const edgeWord = /[\p{Script=Latin}\p{Number}]/u;

const optionIn = (text: string, option: string): boolean => {
  const key = childText(option);
  if (!key) return false;
  if (!/^[a-z]/.test(key)) return text.includes(key);
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{Letter}])${escaped}(?![\\p{Letter}])`, 'iu').test(text);
};

const safeRemainder = (state: TeachState, text: string): boolean => {
  const step = stepAt(state);
  const options = [step.check, step.hintCheck].flatMap((check) => check?.kind === 'accepted'
    ? [...check.accepted, ...check.wrong ?? []] : []);
  return !conflict.test(text) && !/[<>=≠＜＞＝]/.test(text) && !otherNumber.test(normalizeNumberNames(text)) &&
    ![...options, ...state.item.options ?? [], state.item.correctAnswer, ...state.item.acceptedAnswers ?? []].some((key) => optionIn(text, key));
};

// “三颗星星” names something outside the question. Its one number is the answer, if nothing else in it could be.
const boundNumber = /星期|月|点钟?|岁|第|\d\s*[时年月日号]|[年月日号](?=\s*[，,。.!?]|$)|\d\s*[:/]\s*\d|\b(?:o'?\s*clock|years? old|[ap]\.?m\.?)\b/i;
const beforeDate = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s*$/i;
const signedNumber = /(?:负|[-−－]|\b(?:minus|negative))\s*$/i;
const asksBound = (state: TeachState): boolean =>
  /星期|几月|月份|几号|几日|几年|日期|钟面|几岁|年龄|第几|几时|几点|\b(?:date|month|years? old|o'?clock)\b/i.test(`${stepAt(state).question} ${stepAt(state).questionZh ?? ''} ${state.item.question}`);

const loneNumber = (state: TeachState, said: string): string | null => {
  if (boundNumber.test(said) && !asksBound(state)) return null;
  const found = numberOccurrences(said);
  const only = found.length === 1 ? found[0]! : null;
  return only && safeRemainder(state, childText(`${only.before} ${only.after}`)) ? String(only.value) : null;
};

export const recoverReply = (state: TeachState, raw: string, said: string | null | undefined) => {
  if (!said?.trim() || !unclearReplyQuestion(state, raw) || asksQuestion(childText(raw)) || offTopic(childText(raw))) return null;
  const index = raw.indexOf(said);
  if (index < 0) return null;
  const before = raw.slice(0, index), after = raw.slice(index + said.length);
  if ((edgeWord.test(before.at(-1) ?? '') && edgeWord.test(said[0] ?? '')) ||
      (edgeWord.test(after[0] ?? '') && edgeWord.test(said.at(-1) ?? ''))) return null;
  if (!safeRemainder(state, childText(`${before} ${after}`))) return null;
  if ((boundNumber.test(raw) || beforeDate.test(before)) && !asksBound(state)) return null;
  if (numberOccurrences(said).some((number) => signedNumber.test(before + number.before))) return null;
  const whole = readReply(state, said);
  const parsed = whole.kind === 'unclear' ? readReply(state, loneNumber(state, said) ?? said) : whole;
  return parsed.kind === 'answer' && parsed.match !== 'wrong' ? parsed : null;
};
