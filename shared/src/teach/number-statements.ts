import { evalExpr } from '../verify';
import { EXPRESSION, normalizeMath } from './math-expression';
import { impliedComparison, namesCalculation, regroupingClaim, shortNumberClaim } from './math-paraphrases';
import { asNumbers, hasFalseEquation, spokenEquations } from './math-claims';
import { checkPlaceValue, mentionsPlaceValue, placeValueSubject } from './place-value';
import { numberOccurrences } from './spoken-numbers';
import { knownStatement } from './statement-forms';
import { countQuestions, splitSentences } from './speech-shape';
import { namesStoryQuantity, storyArithmeticBad } from './story-arithmetic';

const size = /(?:不?比\s*[\d零一二两三四五六七八九十]|大于|小于|一样多|相等|相差|[<>≥≤≠]|\b(?:than|equal(?:s)?|same as)\b)/i;
const hasResultClaim = /(?:还?剩(?!下?的)|一共|合起来|加起来|等于|(?<![加减乘除])得|是|分成|拆成|合成|凑成|\b(?:leaves?|equals?|makes?|is|are)\b|=)/i;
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
  return Boolean(simple && !hasFalseEquation(t) && (!simple[0].includes('比') || /[大小多少]/.test(simple[0])));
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

const claimForm = /比\s*\d+\s*[大小多少]|的数是|分成|拆成|合成|凑成|\b(?:splits?|splitting|makes?)\b|一共|1共|合起来|加起来|\b(?:and|plus)\b|leaves/i;
const operationForm = /弯下|去掉|拿走|减|take away|minus/i;
const deniedCalc = /不到|不分|不是|不对|(?<!能)不能|does not|cannot|can't|\bnot\b|n['’]t/i;
const claimedThree = (text: string): boolean =>
  claimForm.test(text) || deniedCalc.test(text) || (operationForm.test(text) && hasResultClaim.test(text));

const namedSum = (t: string): boolean | null => {
  const sides = t.match(/一共有?\s*(\d+).{0,16}左边\s*(\d+).{0,10}右边有?\s*(\d+)/);
  if (sides) return Number(sides[2]) + Number(sides[3]) === Number(sides[1]);
  const more = t.match(/比\s*(\d+)\s*多\s*(\d+)\s*的数是\s*(\d+)/);
  if (more) return Number(more[1]) + Number(more[2]) === Number(more[3]);
  const less = t.match(/比\s*(\d+)\s*少\s*(\d+)\s*的数是\s*(\d+)/);
  return less ? Number(less[1]) - Number(less[2]) === Number(less[3]) : null;
};

const trueThree = (t: string, values: number[]): boolean => {
  if (pairedCapacity(t) || negatedEquality(t)) return true;
  const named = namedSum(t);
  if (named !== null) return named;
  const [a, b, c] = values;
  if (a === undefined || b === undefined || c === undefined) return false;
  if (/(\d+)\s*比\s*(\d+)\s*[大多]\s*(\d+)/.test(t)) return a - b === c;
  if (/(\d+)\s*比\s*(\d+)\s*[小少]\s*(\d+)/.test(t)) return b - a === c;
  if (/不|没|\bnot\b|n['’]t/i.test(t)) return false;
  if (/分成|拆成|合成|凑成|\b(?:splits?|splitting|makes?)\b/.test(t)) return a === b + c || (/(?:合成|凑成|makes?)/.test(t) && a + b === c);
  const holds = (x: number, y: number, z: number): boolean => {
    if (/弯下|去掉|拿走|减|take away|minus|leaves/.test(t)) return x - y === z || y - x === z;
    if (/一共|1共|合起来|加起来|\b(?:and|plus)\b/.test(t)) return x + y === z;
    return false;
  };
  if (/弯下|去掉|拿走|减|take away|minus|leaves|一共|1共|合起来|加起来|\b(?:and|plus)\b/.test(t))
    return values.some((z, i) => holds(values[i === 0 ? 1 : 0]!, values[i === 2 ? 1 : 2]!, z));
  return false;
};

const readsAsTrue = (clause: string, subject?: number): boolean => {
  if (hasFalseEquation(clause)) return false;
  const text = asNumbers(clause);
  const values = numberOccurrences(clause).map(({ value }) => value);
  const equations = spokenEquations(clause);
  if (checkPlaceValue(text, subject) === true) return true;
  const fragments = text.split(/[,，]\s*(?:所以|因此|so\b)?\s*/).filter((part) => numberOccurrences(part).length);
  if (fragments.length > 1 && fragments.every((part) => namesCalculation(part) || readsAsTrue(part, subject))) return true;
  if (equations.length === 1 && /[,，]\s*不?是\s*\d+/.test(text)) {
    const other = text.match(/[,，]\s*(不?)是\s*(\d+)/);
    return equations[0]!.isTrue && Boolean(other && (equations[0]!.rhs !== Number(other[2])) === Boolean(other[1]));
  }
  if (equations.length && (values.length <= 3 || equations.length > 1)) return equations.every((eq) => eq.isTrue);
  if (values.length === 2) return trueRelation(text);
  return values.length === 3 && trueThree(text, values);
};

const badStatement = (clause: string, subject?: number, given: readonly number[] = [], story = true): boolean => {
  const check = shortNumberClaim(clause) ?? regroupingClaim(clause) ?? impliedComparison(clause) ?? knownStatement(clause);
  if (check !== null) return !check;
  const pv = checkPlaceValue(asNumbers(clause), subject);
  if (pv !== null) return !pv;
  const values = numberOccurrences(clause);
  if (hasFalseEquation(clause)) return true;
  if (mentionsPlaceValue(clause)) return true;
  if (story && (values.length >= 2 || namesStoryQuantity(clause)) && storyArithmeticBad(clause, given)) return true;
  if (values.length < 2) return false;
  if (values.length === 3 && claimedThree(clause) && !readsAsTrue(clause, subject)) return true;
  const compares = size.test(clause) && !/(?:分成|拆成)一样多/.test(clause);
  return (compares || capacity.test(clause)) && !readsAsTrue(clause, subject);
};

const checkClauses = (parts: readonly string[], given: readonly number[]): { bad: boolean; okClaim: boolean } =>
  parts.reduce<{ bad: boolean; okClaim: boolean; subject?: number }>((acc, part) => {
    const nextSubject = placeValueSubject(asNumbers(part)) ?? acc.subject;
    const ok = readsAsTrue(part, acc.subject) || checkPlaceValue(asNumbers(part), acc.subject) === true || Boolean(spokenEquations(part).length);
    return { bad: acc.bad || badStatement(part, acc.subject, given, false), okClaim: acc.okClaim || ok, subject: nextSubject };
  }, { bad: false, okClaim: false });

const badStatementGroup = (parts: readonly string[], statement: boolean, given: readonly number[] = []): boolean => {
  const trimmed = parts.map((p) => p.trim()).filter(Boolean);
  if (!trimmed.length) return false;
  if (trimmed.length === 1) return badStatement(trimmed[0]!, undefined, given);
  const full = trimmed.join(',');
  const cross = shortNumberClaim(full) ?? regroupingClaim(full) ?? impliedComparison(full) ?? knownStatement(full);
  if (cross !== null) return !cross;
  const clauses = checkClauses(trimmed, given);
  if (clauses.bad) return true;
  if (storyArithmeticBad(full, given)) return true;
  if (clauses.okClaim || pairedCapacity(asNumbers(full))) return false;
  const values = numberOccurrences(full);
  if (values.length === 3 && claimedThree(full) && !readsAsTrue(full)) return true;
  if (spokenEquations(full).length === 1 && /[,，]\s*不?是\s*\d+/.test(asNumbers(full))) return !readsAsTrue(full);
  return false;
};

const statementClauses = (sentence: string, isQuestion: boolean): readonly string[] => {
  const parts = sentence.split(/[,，;；]/);
  if (!isQuestion) return parts;
  const tail = parts.at(-1)?.trim() ?? '';
  if (parts.length > 1 && confirm.test(tail)) return parts.slice(0, -1);
  if (/^(?:还是|或者|or\b)/i.test(tail)) return parts.slice(0, -2);
  return prompt.test(sentence) ? parts.slice(0, -1) : parts;
};

// Every non-question clause goes through the same statement check; choice alternatives stay open.
export const numberStatementProblems = (line: string, given: readonly number[] = []): string[] => {
  const sentences = splitSentences(line);
  const bad = sentences.some((sentence, i) => {
    const question = i === sentences.length - 1 && countQuestions(line) > 0;
    return badStatementGroup(statementClauses(sentence, question), !question, given);
  });
  return bad ? ['contains a false calculation or unreadable number statement; use a checked equation, split or comparison, or ask an open question'] : [];
};
