import { expect, it } from 'vitest';
import { givesAnswer, hintGivesAnswer } from './hint';

const leads = ['答案是', '答案为', '得数是', '结果是', '所以是', '一共是', '□里是', '_里是', '就填', '填上', '填', '不是#，是'];
const spaces = [' ', '  ', '　', '\n'];
const fullWidth = (s: string) => s.replace(/[!-~]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0xfee0));
const hintForms = (lead: string, value: string, other: string) => {
  const text = lead.replace('#', other) + value + '。';
  const ascii = text.replace('，', ',').replace('。', '.');
  return [text, ascii, fullWidth(ascii)].flatMap((form) => spaces.map((space) => [...form].join(space)));
};
const signQuestions = ['6 ○ 9 里填 >、< 还是 =？', '在圆圈里填合适的符号。'];
const signs = ['>', '<', '='];

const signRows = ([answer, other]: [string, string]) => leads.flatMap((lead) =>
  hintForms(lead, answer, other).flatMap((hint) => signQuestions.map((question) => ({ hint, answer, question }))));

it('KEEP: every old lead still gives away a sign across whitespace', { meta: { guards: ['R366.78'] } }, () => {
  const rows = signs.flatMap((answer, i) => signRows([answer, signs[(i + 1) % signs.length]!]));
  expect(rows.filter(({ hint, answer, question }) => !givesAnswer(hint, answer, question))).toEqual([]);
});

it('KEEP: every old lead still gives away a formula across whitespace', { meta: { guards: ['R366.79'] } }, () => {
  const answer = '16+4=20';
  const rows = leads.flatMap((lead) => hintForms(lead, answer, '16-4=12').flatMap((hint) =>
    signQuestions.map((question) => ({ hint, question }))));
  expect(rows.filter(({ hint, question }) => !givesAnswer(hint, answer, question))).toEqual([]);
  expect(givesAnswer('算式是 1 6 + 4 = 20。', answer)).toBe(true);
});

it('KEEP: every old lead with whitespace still gives away a stated number', { meta: { guards: ['R366.80'] } }, () => {
  const answer = '2';
  const questions = ['4 - 2 = □，也可以比较 >、< 和 =。', '从 4 里拿走 2 个，还剩几个？'];
  const rows = leads.flatMap((lead) => hintForms(lead, answer, '1'));
  expect(rows.filter((hint) => !hintGivesAnswer(hint, { answer, q_zh: questions[0], q_en: questions[1] }))).toEqual([]);
  const oldLeads = leads.filter((lead) => !lead.includes('#'));
  const oldStated = oldLeads.flatMap((lead) => spaces.map((space) =>
    `${lead.replace(/^([□_])/, `$1${space}`)}${space}二2 加几？`));
  expect(oldStated.filter((hint) => !hintGivesAnswer(hint, { answer: '22', q_zh: '22 加几？', q_en: 'What is 22 plus 4?' }))).toEqual([]);
});

it('KEEP: ASCII and Unicode hyphens join English number words', { meta: { guards: ['R366.81'] } }, () => {
  for (const hyphen of ['-', '‐', '‑']) {
    const word = `twenty${hyphen}one`;
    expect(givesAnswer(`The answer is ${word}.`, '21')).toBe(true);
    expect(givesAnswer(`Subtract ${word} from 45. How many are left?`, '21', `45 minus ${word} is what?`)).toBe(false);
  }
});
