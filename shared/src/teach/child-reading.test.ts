import { expect, it } from 'vitest';
import { answerVariants, replyGroups } from './child-replies.data';
import { readChildUtterance } from './parse-child';

const reading = (group: typeof replyGroups[number], text: string): string => {
  const result = readChildUtterance(text, group.step, group.item);
  return result.kind === 'answer' ? result.match : result.kind;
};

const compare = (select: (label: string, text: string) => boolean) =>
  replyGroups.flatMap((group) => Object.entries(group.readings).flatMap(([expected, replies]) =>
    replies.filter((text) => select(group.label, text)).flatMap((text) => {
      const actual = reading(group, text);
      return actual === expected ? [] : [`${group.label}: ${text} → ${actual}, expected ${expected}`];
    })));

it('STEP: B1 reads an entire negative answer with ordinary words and a short reason', { meta: { guards: ['R367.2'] } }, () => {
  expect(compare((label) => label === '不够')).toEqual([]);
});

it('STEP: B2 true complete equations identify the result or the missing operand', { meta: { guards: ['R367.3'] } }, () => {
  expect(compare((label, text) => label.startsWith('expected') && /[加减=+]/.test(text))).toEqual([]);
});

it('STEP: B3 repeat and waiting phrases and malformed numerals never become numbers', { meta: { guards: ['R367.4'] } }, () => {
  expect(compare((label) => label.startsWith('expected 1') || label === 'expected 0')).toEqual([]);
});

it('STEP: B5 only a complete answer can match the final number', { meta: { guards: ['R367.5'] } }, () => {
  expect(compare((label) => label.includes('step1'))).toEqual([]);
});

it('STEP: the Chinese English and mixed reply table defines right wrong and unclear readings', { meta: { guards: ['R367.6'] } }, () => {
  expect(replyGroups.flatMap(({ readings }) => Object.values(readings).flat()).length).toBeGreaterThanOrEqual(150);
  expect(compare(() => true)).toEqual([]);
});

it('STEP: the scripted response templates preserve their selected answer', { meta: { guards: ['R367.7'] } }, () => {
  const en = replyGroups.find(({ label }) => label === 'is/are')!;
  const zh = replyGroups.find(({ label }) => label === '不够')!;
  expect(answerVariants.en.map((form) => reading(en, form.replace('{}', 'is')))).toEqual(Array(5).fill('step'));
  expect(answerVariants.zh.map((form) => reading(zh, form.replace('{}', '不够')))).toEqual(Array(5).fill('step'));
});

it('STEP: B2 true equations work for a step with an accepted numeric answer list', { meta: { guards: ['R367.46'] } }, () => {
  const group = replyGroups.find(({ label }) => label === 'expected 2')!;
  const step = { ...group.step, check: { kind: 'accepted' as const, accepted: ['2'], wrong: ['3+1=4'] } };
  expect(readChildUtterance('8+2=10', step, group.item)).toMatchObject({ match: 'step' });
  expect(readChildUtterance('3+1=4', step, group.item)).toMatchObject({ kind: 'unclear' });
});
