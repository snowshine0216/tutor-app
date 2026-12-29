// The hint of an English fill-in question whose answer is a word (T148). The general filter counts words: it lets
// "Choose is." pass when the question prints its choices, and refuses "Is she one person?" when it does not.
import { hintGivesAnswer } from './hint';
import { WORD, escape } from './hint-before';

type Asked = { question: string; answer: string };

const BLANK = /_+|[（(]\s*[)）]/;
// Little words a good hint needs for itself: only naming them as the answer gives them away.
const GRAMMAR = /^(?:am|is|are|was|were|be|a|an|the|do|does|did|has|have|had|can|in|on|at|to|of|it|i|my|he|she|we|you|they)$/i;
const TELLS = '(?:choose|pick|select|circle|use|write|say|put|need|fill\\s+in|(?:answer|word|choice)\\s+is|选|用|填|写|答案是|应该是)';

const choicesOf = (question: string): string[] =>
  (question.match(/[（(]([^（）()]*\/[^（）()]*)[)）]/)?.[1] ?? '').split('/').map((s) => s.trim()).filter(Boolean);
const names = (text: string, word: string) => new RegExp(`(?<![A-Za-z'])${escape(word)}(?![A-Za-z'])`, 'i').test(text);

// "a" also starts "use a finger": there it is the answer only when nothing it belongs to follows.
const tells = (text: string, word: string) => {
  const end = /^a$/i.test(word) ? "(?=\\s*(?:$|[^A-Za-z\\s]|(?:here|before|with|for|because)\\b))" : "(?![A-Za-z'])";
  return new RegExp(`${TELLS}\\s*(?:the\\s+word\\s+)?["'“‘「]?${escape(word)}${end}`, 'i').test(text);
};

/** The sentence with its blank filled in: the word before or after the blank, together with the answer. */
const fills = (text: string, { question, answer }: Asked) => {
  const [before = '', after = ''] = question.split(BLANK);
  const left = before.match(/([A-Za-z']+)\s+$/)?.[1];
  const right = after.match(/^\s+([A-Za-z']+)/)?.[1];
  return Boolean(left && names(text, `${left} ${answer}`)) || Boolean(right && names(text, `${answer} ${right}`));
};

const namedAsAnswer = (hint: string, asked: Asked): boolean => {
  const others = choicesOf(asked.question).filter((c) => c.toLowerCase() !== asked.answer.toLowerCase());
  const offers = (s: string) => /\bor\b|还是|或/i.test(s) && (!others.length || others.some((o) => names(s, o)));
  const rule = others.some((o) => tells(hint, o)); // "Use is for one, use are for many": the choice is still hers
  return hint.split(/[.。!！?？;；\n]/).some((s) => !offers(s) && (fills(s, asked) || (!rule && tells(s, asked.answer))));
};

/** Whether the hint of an explained question gives its answer. */
export const explainHintGivesAnswer = (hint: string, asked: Asked): boolean => {
  const answer = asked.answer.trim();
  const general = () => hintGivesAnswer(hint, { answer, q_zh: asked.question, q_en: asked.question });
  if (!WORD.test(answer) || !BLANK.test(asked.question)) return general();
  const text = hint.normalize('NFKC').replace(/\s+/g, ' ');
  return namedAsAnswer(text, { ...asked, answer }) || (!GRAMMAR.test(answer) && general());
};
