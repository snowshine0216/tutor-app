import { itemStatus, type GradedItem } from '@tutor/shared';

export const worksheetCases = {
  'expressions.png': ['7+7', '15-1', '9+10', '20-1', '1个十和4个一', '1个十和9个一', '20的前个数'],
  'verdict.png': ['15的前个数', '7+7', '15-1'],
  'matching.jpg': ['e. happy and smiling', 'h. toys you can build with', 'c. not kind', 'f. shows good manners',
    'a. makes people laugh', 'g. shows courage', 'd. shows bad manners', 'b. caring and helpful'],
};
const endpoints = { blocks: 'h', polite: 'f', rude: 'd', mean: 'c', kind: 'b', funny: 'a', cheerful: 'e', brave: 'g' };
const clean = (s: string) => s.replace(/\s/g, '').replace(/[−－]/g, '-').replace('＋', '+').replace('前一个', '前个');

export const expressionFailures = (items: GradedItem[]) =>
  [...new Set([...worksheetCases['expressions.png'], ...worksheetCases['verdict.png']])].filter(answer =>
    !items.some(i => clean(i.student_answer) === answer && itemStatus(i) === 'right' && i.verified && clean(i.correct_answer) === answer));

export const optionFailures = (options: string[]) =>
  worksheetCases['matching.jpg'].filter((line, i) => line !== options[i]).concat(options.slice(8));

export const matchFailures = (items: GradedItem[]) => Object.entries(endpoints).flatMap(([word, label]) => {
  const row = items.find(i => i.check?.kind === 'match' && i.question.toLowerCase().endsWith(' ' + word));
  if (!row) return [word + ' missing'];
  if (row.correct_answer !== label) return [word + ' key'];
  if (itemStatus(row) === 'suspect') return [word + ' needs confirmation'];
  return row.student_answer === label && itemStatus(row) === 'right' ? [] : [word + ' endpoint'];
});
