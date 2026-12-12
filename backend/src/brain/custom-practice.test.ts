import { it, expect } from 'vitest';
import { makePractice } from './practice';
import { fakeProvider } from './fake';

const items = Array.from({ length: 12 }, (_, i) => ({ level: i % 6 + 1, q_zh: i % 3 === 0 ? `${i}+1=?` : i % 3 === 1 ? `□+1=${i + 2}` : `小猫有${i}条鱼，又得到1条，一共有几条？`, q_en: '', answer: String(i + 1), choices: [], check: { kind: 'arith', expr: `${i}+1` } }));
it('respects a custom count of twelve and carries requirements to the provider', async () => {
  const provider = fakeProvider([JSON.stringify({ items })]);
  const result = await makePractice({ provider, effort: 'off', record: () => {}, now: () => new Date() }, { subject: 'math', skill: '加法', count: 12, difficulty: 'medium', requirements: '数字控制在20以内' });
  expect(result.items).toHaveLength(12);
  expect(provider.calls[0].prompt).toContain('Make 12');
  expect(provider.calls[0].prompt).toContain('数字控制在20以内');
});

it('does not trust knowledge IDs returned by a model', async () => {
  const { parsePractice } = await import('./parse');
  const parsed = parsePractice(JSON.stringify({ items: [{ ...items[0], knowledgeId: 999, topic: 'untrusted' }] }));
  expect(parsed.items[0]).not.toHaveProperty('knowledgeId');
  expect(parsed.items[0]).not.toHaveProperty('topic');
});
