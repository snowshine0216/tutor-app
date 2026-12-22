import { expect, it } from 'vitest';
import { worksheetIntro } from './worksheet';

const summary = { subject: 'english', includeSummary: true } as const;
const item = (answer: string) => ({ level: 1, answer, q_zh: '', q_en: 'Fill in the blank: ____.', choices: [] });
const entry = (topic: string, id: number, note = '') => ({ id, topic, note, pitfalls: '' });

it('retains safe details for each selected topic without generated tips', { meta: { guards: ['R151.1'] } }, () => {
  const entries = [
    entry('Food – orange, bread, salad, dumplings', 2),
    entry('people\npolite，kind，友善', 7),
    entry('My body', 9, 'arms, toes, fingers'),
  ];
  const items = ['bread', 'kind', 'fingers'].map(item);
  const [section] = worksheetIntro(entries, summary, items);
  expect(section.title).toBe('Key Points');
  for (const word of ['Food', 'orange', 'salad', 'dumplings', 'people', 'polite', 'My body', 'arms', 'toes']) {
    expect(section.body).toContain(word);
  }
  expect(section.body).not.toMatch(/bread|kind|fingers|友善/);
  expect(worksheetIntro(entries, { ...summary, includeSummary: false }, items)).toEqual([]);
  expect(worksheetIntro(entries, { ...summary, useMethods: false }, items)[0].body).not.toContain('toes');
});

it('preserves safe siblings under permutations of selection, separator and answer position', { meta: { guards: ['R151.2'] } }, () => {
  const words = ['lettuce', 'watermelon', 'eggplant', 'pineapple', 'carrots', 'sweet potatoes', 'cauliflower', 'blueberries', 'strawberries'];
  for (const separator of [', ', '; ', '、', '\n']) {
    const food = entry('Food: ' + words.join(separator), 1);
    const body = entry('Body – arms, fingers', 2);
    for (const entries of [[food, body], [body, food]]) {
      for (const hidden of words) {
        const [section] = worksheetIntro(entries, summary, [item(hidden.toUpperCase()), item('arms')]);
        const blocks = section.body.split('\n\n');
        expect(blocks).toHaveLength(2);
        expect(blocks[entries.indexOf(body)]).toContain('fingers');
        expect(section.body).not.toContain('arms');
        const list = blocks[entries.indexOf(food)];
        for (const word of words) expect(list.includes(word)).toBe(word !== hidden);
      }
    }
  }
});

it('omits complete spelling solutions and punctuated answers from the first section', { meta: { guards: ['R151.3'] } }, () => {
  const entries = [entry('Food – peaches, dumplings, bread', 1), entry('Offers – Sure, here you are.', 2)];
  const items = [{ ...item('u'), q_en: 'Write the missing letter: d __ mplings' }, item('Sure, here you are.')];
  const [section] = worksheetIntro(entries, summary, items);
  expect(section.body).toContain('peaches');
  expect(section.body).toContain('bread');
  expect(section.body).not.toMatch(/dumplings|Sure, here you are/i);
});

it('retains safe note details alongside list headings and bilingual vocabulary', { meta: { guards: ['R154.1'] } }, () => {
  const entries = [entry('Food – orange, bread, salad', 1, 'peaches, beans, pears'),
    entry('Lunch', 2, 'orange 橙子, bread 面包, salad 沙拉, green peppers（青椒）')];
  const [section] = worksheetIntro(entries, summary, [item('bread')]);
  const [food, lunch] = section.body.split('\n\n');
  for (const word of ['orange', 'salad', 'peaches', 'beans', 'pears']) expect(food).toContain(word);
  for (const word of ['orange', 'salad', 'green peppers']) expect(lunch).toContain(word);
  expect(section.body).not.toMatch(/bread|[\u4e00-\u9fff]/);
});
