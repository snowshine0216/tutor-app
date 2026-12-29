// Preserve every pre-T156 non-number rejection and every explicit numeric SAYS rejection.
// Call with NFKC text. The old numeric mention count is superseded by the operand rules.
import { chineseToNum } from './numerals';

export const CMP = ['>', '<', '='];
export const CALCULATION = /\d+(?:[+\-−×÷]\d+)+=\d+/g;
const squeeze = (s: string) => s.replace(/\s/g, '').replace(/＝/g, '=').replace(/＞/g, '>').replace(/＜/g, '<');
export const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const count = (text: string, re: RegExp) => (text.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length;

const leads = (boxGap: string) => `答案是|答案为|得数是|结果是|所以是|一共是|[□_]${boxGap}里是|就填|填上|填`;
const correction = '不是[^。！？]*[，,]是';
const SAYS = (a: string) => new RegExp(`(?:${leads('\\s*')})\\s*${a}(?!\\d|\\.\\d)`);
export const statesSign = (text: string, a: string) => new RegExp(`(?:${leads('')}|${correction})${escape(a)}`).test(text);

export const offersSigns = (text: string, signs: string, a: string) =>
  (/还是|或是|或者/.test(signs) || /\bor\b/i.test(text)) && CMP.filter((c) => c !== a).some((c) => signs.includes(c));
export const wordGiven = (text: string, a: string, question: string) => {
  const re = new RegExp(`\\b${escape(a)}\\b`, 'i');
  return count(text, re) > count(question, re);
};

const signGiven = (text: string, a: string, question: string) => {
  const signs = (s: string) => squeeze(s).replace(CALCULATION, '');
  const t = signs(text);
  if (SAYS(escape(a)).test(t) || new RegExp(`(?:${correction}|所以是)${escape(a)}`).test(t)) return true;
  if (offersSigns(text, t, a)) return false;
  return count(t, new RegExp(escape(a))) > count(signs(question), new RegExp(escape(a)));
};

export const WORD = /^[A-Za-z][A-Za-z\s'-]*$/;
export const FORMULA = /[=+\-−×÷]/;
const nonNumberGiven = (text: string, a: string, question: string) => {
  if (CMP.includes(a)) return signGiven(text, a, question);
  if (WORD.test(a)) return wordGiven(text, a, question);
  if (FORMULA.test(a)) return count(squeeze(text), new RegExp(escape(squeeze(a)))) > count(squeeze(question), new RegExp(escape(squeeze(a))));
  return false;
};

export const previousNonNumber = (text: string, a: string, questions: readonly string[]) => {
  const shown = questions.filter(Boolean);
  return (shown.length ? shown : ['']).every((q) => nonNumberGiven(text, a, q.normalize('NFKC')));
};

// “一对一对” describes pairing and “一份是几” asks about a share.
export const chineseQuantities = (s: string) => s.replace(/(?:用●)?一对一对/g, '成对').replace(/一份(?=是几|有几|是多少)/g, '每份');
export const CHINESE_NUMBER = /[零〇一二两三四五六七八九十百]+/g;
export const chineseIdiom = (word: string, after: string) => word.length === 1 && /^[起样边共些般定直下看想试遍比数]/.test(after);
const numericText = (s: string) => chineseQuantities(s).replace(CHINESE_NUMBER, (word, at: number, text: string) => {
  const after = text.slice(at + word.length);
  if (chineseIdiom(word, after)) return word;
  return String(chineseToNum(word));
});

export const previousNumberStatement = (text: string, a: string) => SAYS(a).test(numericText(text));
