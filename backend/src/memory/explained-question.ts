import { questionNumericText, type Subject } from '@tutor/shared';
import { clean, profileOfText, sameItem } from './question';

const BRACKETS = /\(([^()]*)\)|\[([^\[\]]*)\]|【([^【】]*)】/gu;
const EDITORIAL = /^\s*(?:第\s*\d+\s*[题页]|页码?\s*\d+|\d+\s*(?:页|分|分值)|(?:question|page|p\.)\s*\d+|\d+\s*(?:marks?|points?|pts?\.?))\s*$/i;

const withoutLabels = (text: string) => text.replace(BRACKETS, (note, round, square, corner) =>
  EDITORIAL.test(round ?? square ?? corner) ? ' ' : note);

const withoutNotes = (text: string) => text.replace(BRACKETS, (note, round, square, corner) => {
  const inside: string = round ?? square ?? corner;
  if (EDITORIAL.test(inside)) return ' ';
  return /\d/.test(inside) || clean(`(${inside})`) ? note : ' ';
});

// A sign counts beside an operand, including before the first one in □+5=12.
const SIGN = /[+\-−–—~×✕✖÷*/=≠≈<>≤≥]|(?<=[\d□)]\s*)[xX·⋅∙](?=\s*[\d□(])/g;
const OPERATORS = new Map([
  ['−', '-'], ['–', '-'], ['—', '-'], ['~', '-'],
  ...['×', '✕', '✖', 'x', 'X', '·', '⋅', '∙'].map(op => [op, '*'] as const), ['÷', '/'],
]);

const signsOf = (q: string) => [...q.matchAll(SIGN)].filter(({ 0: sign, index }) =>
  /[\d□)]\s*$/.test(q.slice(0, index)) || /^\s*[\d□(]/.test(q.slice(index + sign.length)));

// The written calculations with their blanks and brackets in place: 9-□=4 is not □-9=4. A last blank is only where she writes.
const CALCULATION = /[\d□()+\-*/=≠≈<>≤≥\s]+/g;
const calculationsOf = (text: string) => (text.match(CALCULATION) ?? []).filter(run => /\d/.test(run) && /[+\-*/=≠≈<>≤≥]/.test(run))
  .map(run => run.replace(/\s/g, '').replace(/=□$/, '=')).join(' ');

type Figure = Parameters<typeof sameItem>[0]['figure'];

export const explainedIdentity = (q: { question: string; figure?: Figure }) => {
  const numeric = questionNumericText(q.question.normalize('NFKC'));
  const base = withoutNotes(numeric).replace(/\(\s*\)|_+/g, '□')
    .replace(/一共/g, '').replace(/一边([^，。！？,!?.]*?)一边/g, '$1').replace(/相同/g, '一样');
  const signs = signsOf(base);
  const ops = signs.map(([sign]) => OPERATORS.get(sign) ?? sign).join('');
  const text = signs.reduceRight((s, { 0: sign, index }, i) => s.slice(0, index) + ops[i] + s.slice(index + sign.length), base);
  return { text, figure: q.figure, profile: profileOfText(text), ops, calculations: calculationsOf(text), wording: profileOfText(withoutLabels(numeric)).key };
};

type Identity = ReturnType<typeof explainedIdentity>;
const exactWording = (subject: Subject) => subject === 'chinese' || subject === 'english';

export const sameExplainedItem = (a: Identity, b: Identity, subject: Subject): boolean => {
  if (a.profile.numbers !== b.profile.numbers || a.ops !== b.ops || a.calculations !== b.calculations) return false;
  if (a.figure || b.figure) return sameItem(a, b);
  if (exactWording(subject)) return a.wording === b.wording;
  return sameItem(a, b);
};
