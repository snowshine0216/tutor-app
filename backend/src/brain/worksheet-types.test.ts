import { expect, it } from 'vitest';
import type { Entry } from '@tutor/shared';
import { fakeProvider } from './fake';
import { makeWorksheet } from './worksheet';

const topics: Entry[] = [
  { id: 10, subject: 'english', topic: 'Home – live, lunch', note: '', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 },
  { id: 11, subject: 'english', topic: 'Pets – cat, milk', note: '', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 },
];

const req = 'English only; include fill in the blank, dialogue, reading, spelling';

const firstBatch = [
  { level: 1, q_zh: '', q_en: 'A: Where ___ you live?\nB: I live in China.', answer: 'do', choices: [] },
  { level: 2, q_zh: '', q_en: 'Ben has a cut on his hand. Lily puts a bandage on his hand. Ben says, "Thank you."\nWhat does Lily put on Ben\'s hand?', answer: 'a bandage', choices: [] },
  { level: 3, q_zh: '', q_en: 'Write the missing letter: h __ me', answer: 'o', choices: [] },
  { level: 4, q_zh: '', q_en: 'A: When do you eat lunch?\nB: I eat it at noon.', answer: 'at noon', choices: ['at noon', 'at night', 'in the morning'] },
];

const secondBatchNoBlank = [
  { level: 1, q_zh: '', q_en: 'A: What do you drink?\nB: I drink milk.', answer: 'milk', choices: [] },
  { level: 2, q_zh: '', q_en: 'Tom has a blue ball. He plays in the park.\nWhere does Tom play?', answer: 'in the park', choices: [] },
  { level: 3, q_zh: '', q_en: 'Write the missing letter: c __ t', answer: 'a', choices: [] },
  { level: 4, q_zh: '', q_en: 'A: Do you like cats?\nB: Yes, I do.', answer: 'Yes, I do.', choices: ['Yes, I do.', 'No, I run.', 'It is blue.'] },
];

const deps = (provider: ReturnType<typeof fakeProvider>) => ({ provider, effort: 'off' as const, record: () => {}, now: () => new Date() });

it('R360: succeeds across two English topics when batch 1 covers all four types via combined forms and batch 2 has no fill-blank', { meta: { guards: ['R360.3'] } }, async () => {
  const provider = fakeProvider([JSON.stringify({ items: firstBatch }), JSON.stringify({ items: secondBatchNoBlank })]);
  const set = await makeWorksheet(deps(provider), topics, { subject: 'english', count: 8, requirements: req }, []);
  expect(set.items).toHaveLength(8);
  expect(provider.calls).toHaveLength(2);
  expect(provider.calls[1].prompt).toContain('Earlier batches already used: dialogue, fill-blank, reading, spelling');
});

it('R360: rejects a whole sheet that still lacks a requested type after repair', { meta: { guards: ['R360.4'] } }, async () => {
  const provider = fakeProvider([
    JSON.stringify({ items: secondBatchNoBlank.map((it, k) => ({ ...it, q_en: `${it.q_en} (${k + 1})` })) }),
    JSON.stringify({ items: secondBatchNoBlank }),
  ]);
  await expect(makeWorksheet(deps(provider), topics, { subject: 'english', count: 8, requirements: req }, []))
    .rejects.toMatchObject({ code: 'no_items', message: expect.stringContaining('fill-blank') });
  expect(provider.calls).toHaveLength(3);
});
