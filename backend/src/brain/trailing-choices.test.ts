import { expect, it } from 'vitest';
import { parseLesson } from './reading-parse';
import { withoutTrailingChoices } from './trailing-choices';

it('takes away choices that are written again after the sentence', { meta: { guards: ['R404.9'] } }, () => {
  expect(withoutTrailingChoices('How many are left? 6 8 9', ['6', '8', '9'])).toBe('How many are left?');
  expect(withoutTrailingChoices('“河”的偏旁是（ ）。三点水 口字旁 木字旁', ['三点水', '口字旁', '木字旁'])).toBe('“河”的偏旁是（ ）。');
  expect(withoutTrailingChoices('She ___ my teacher. A. am B. is C. are', ['am', 'is', 'are'])).toBe('She ___ my teacher.');
});

it('keeps a sentence whose own words are the choices, or that has only one of them', { meta: { guards: ['R404.10'] } }, () => {
  expect(withoutTrailingChoices('Which is bigger, 6 8', ['6', '8'])).toBe('Which is bigger, 6 8');
  expect(withoutTrailingChoices('How many are left? 9', ['6', '8', '9'])).toBe('How many are left? 9');
  expect(withoutTrailingChoices('6 8 9', ['6', '8', '9'])).toBe('6 8 9');
});

it('shows a choose question once, with its choices apart', { meta: { guards: ['R404.11'] } }, () => {
  const raw = JSON.stringify({ subject: 'math', questions: [{
    label: '1', kind: 'choose', sentence: 'There are 18 birds. 10 fly away. How many are left? 6 8 9', options: ['6', '8', '9'],
    meaning: '还剩几只？', prompt: '你能试试吗？', answer: '8', check: { kind: 'arith', expr: '18-10' },
  }] });
  expect(parseLesson(raw).questions[0]).toMatchObject({ sentence: 'There are 18 birds. 10 fly away. How many are left?', options: ['6', '8', '9'], answer: '8' });
});

it('takes the choices off a question read as a blank to fill, too', { meta: { guards: ['R411.45'] } }, () => {
  const raw = JSON.stringify({ subject: 'chinese', questions: [{
    label: '4', kind: 'fill', sentence: '“日”加一笔可以变成（ ）。目 田 白', options: ['目', '田', '白'], meaning: '问“日”加一笔变成哪个字。', prompt: '你想到哪个字？', answer: '',
  }] });
  expect(parseLesson(raw).questions[0]).toMatchObject({ sentence: '“日”加一笔可以变成（ ）。', options: ['目', '田', '白'] });
});
