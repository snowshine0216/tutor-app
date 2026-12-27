import { evalExpr } from '../verify';
import { EXPRESSION, normalizeMath } from './math-expression';
import { impliedComparison, namesCalculation, regroupingClaim, shortNumberClaim } from './math-paraphrases';
import { asNumbers, hasFalseEquation, spokenEquations } from './math-claims';
import { numberOccurrences } from './spoken-numbers';
import { countQuestions, splitSentences } from './speech-shape';

const size = /(?:不?比|大于|小于|一样多|相等|相差|[<>≥≤≠]|\b(?:than|equal(?:s)?|same as)\b)/i;
const capacity = /(?:不?够|不能|可以)(?:拿走|减)|减不了/;
const prompt = /几|多少|哪|什么|吗(?:\s|$)|还是|要不要|\b(?:or|how|which|what|can|could|would|does|is|are)\b/i;
const confirm = /(?:对|好|行|明白|懂|知道|看到)了?吗|\b(?:right|okay|got it)\b/i;

const trueRelation = (t: string): boolean => {
  const cmp = t.match(/(\d+)\s*(?:(?:is|means)\s+)?['"]?\s*(?:means\s+)?(bigger|greater|more|smaller|less|fewer) than\s*(\d+)/i);
  if (cmp) return /bigger|greater|more/i.test(cmp[2]!) ? Number(cmp[1]) > Number(cmp[3]) : Number(cmp[1]) < Number(cmp[3]);
  const bound = t.match(/(\d+)\s*(?:个)?(?:不够|不能|可以|够)\s*(?:拿走|减)\s*(\d+)/);
  if (bound) return /不够|不能/.test(bound[0]) === (Number(bound[1]) < Number(bound[2]));
  const impossible = t.match(/(\d+)\s*减\s*(\d+)\s*减不了/);
  if (impossible) return Number(impossible[1]) < Number(impossible[2]);
  const simple = t.match(/\d+\s*(?:[<>≥≤≠]|大于|小于|比)\s*\d+\s*[大小多少]?/);
  return Boolean(simple && !hasFalseEquation(simple[0]) && (!simple[0].includes('比') || /[大小多少]$/.test(simple[0])));
};

const negatedEquality = (text: string) => {
  const match = normalizeMath(text).match(new RegExp(`(${EXPRESSION})\\s*(?:不是|is not)\\s*(${EXPRESSION})`));
  if (!match) return false;
  const [a, b] = match.slice(1).map(evalExpr);
  return a != null && b != null && a !== b;
};

const pairedCapacity = (text: string) => {
  const match = text.match(/(\d+)\s*(?:个)?(不?够)\s*(?:拿走|减)\s*(\d+)\s*(?:个)?[,，]\s*(\d+)\s*(?:个)?(不?够)$/);
  if (!match) return false;
  const [, a, first, b, c, second] = match;
  return (Number(a) < Number(b)) === (first === '不够') && (Number(c) < Number(b)) === (second === '不够');
};

const trueThree = (t: string, values: number[]): boolean => {
  if (pairedCapacity(t) || negatedEquality(t)) return true;
  const [a, b, c] = values;
  if (a === undefined || b === undefined || c === undefined) return false;
  if (/分成|拆成|合成|\b(?:split|make)\b/.test(t)) return a === b + c || (/合成|make/.test(t) && a + b === c);
  if (/弯下|去掉|拿走|减|take away|minus|leaves/.test(t)) return a - b === c;
  if (/一共|合起来|加起来|\b(?:and|plus)\b/.test(t)) return a + b === c;
  return false;
};

const placeValue = (t: string): boolean => {
  const units = t.match(/(\d+)\s*是\s*(\d+)\s*的个位/);
  if (units) return Number(units[1]) === Number(units[2]) % 10;
  const ones = t.match(/(\d+)\s*的个位\s*(?:是|有)\s*(\d+)/);
  if (ones) return Number(ones[1]) % 10 === Number(ones[2]);
  return regroupingClaim(t) === true;
};

const readsAsTrue = (clause: string): boolean => {
  if (hasFalseEquation(clause)) return false;
  const text = asNumbers(clause);
  const values = numberOccurrences(clause).map(({ value }) => value);
  const equations = spokenEquations(clause);
  if (placeValue(text)) return true;
  const fragments = text.split(/[,，]\s*(?:所以|因此|so\b)?\s*/).filter((part) => numberOccurrences(part).length);
  if (fragments.length > 1 && fragments.every((part) => namesCalculation(part) || readsAsTrue(part))) return true;
  if (equations.length === 1 && /[,，]\s*不?是\s*\d+/.test(text)) {
    const other = text.match(/[,，]\s*(不?)是\s*(\d+)/);
    return equations[0]!.isTrue && Boolean(other && (equations[0]!.rhs !== Number(other[2])) === Boolean(other[1]));
  }
  if (equations.length && (values.length <= 3 || equations.length > 1)) return equations.every((eq) => eq.isTrue);
  if (values.length === 2) return trueRelation(text);
  return values.length === 3 && trueThree(text, values);
};

const badStatement = (clause: string): boolean => {
  const check = shortNumberClaim(clause) ?? regroupingClaim(clause) ?? impliedComparison(clause);
  if (check !== null) return !check;
  const values = numberOccurrences(clause);
  if (hasFalseEquation(clause)) return true;
  if (/个位\s*(?:是|有)\s*[\d一二三四五六七八九]|[\d一二三四五六七八九]\s*的个位/.test(clause)) return !placeValue(asNumbers(clause));
  if (values.length < 2) return false;
  return (values.length >= 3 || size.test(clause) || capacity.test(clause)) && !readsAsTrue(clause);
};

const questionHasFalseLead = (sentence: string): boolean => {
  const parts = sentence.split(/[,，;]/);
  const tail = parts.at(-1)?.trim() ?? '';
  if (/^(?:还是|或者|or\b)/i.test(tail)) return false;
  const lead = parts.slice(0, -1).join(',');
  if (!lead) return false;
  const result = impliedComparison(lead);
  return result === false || hasFalseEquation(lead);
};

// A choice question may quote alternatives. Statements before it still have to be true.
export const numberStatementProblems = (line: string): string[] => {
  const sentences = splitSentences(line);
  const bad = sentences.some((sentence, i) => {
    const question = i === sentences.length - 1 && countQuestions(line) > 0;
    if (question && prompt.test(sentence) && !confirm.test(sentence)) return questionHasFalseLead(sentence);
    if (question && /[,，]/.test(sentence)) {
      const parts = sentence.split(/[,，]/);
      if (confirm.test(parts.at(-1) ?? '')) return badStatement(parts.slice(0, -1).join(','));
    }
    return badStatement(sentence);
  });
  return bad ? ['contains a false calculation or unreadable number statement; use a checked equation, split or comparison, or ask an open question'] : [];
};
