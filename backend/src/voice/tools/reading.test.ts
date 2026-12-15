import { describe, expect, it } from 'vitest';
import { readingKit } from './reading';
import type { KeyedLesson } from '../../brain/reading';

const q = (n: number, options: string[], answer: string) => ({ n, sentence: `Question ${n}`, options, keywords: [], meaning: 'm', prompt: '?', answer, check: { kind: 'none' as const } });
const lesson: KeyedLesson = { id: 'r', subject: 'english', questions: [q(1, ['sister', 'grandfather', 'uncle'], 'grandfather'), q(2, ['aunt', 'uncle'], 'aunt'), q(3, [], '')] };
const run = async (args: Record<string, unknown>, name = 'check_answer') =>
  (await readingKit(lesson).run([{ callId: 'c', name, args }]))[0].output as Record<string, unknown>;

describe('readingKit (D69: 拍照读题 voice checks her answer by code)', () => {
  it('declares only check_answer', () => {
    expect(readingKit(lesson).specs.map((s) => s.name)).toEqual(['check_answer']);
  });
  it('marks her answer against the key of the question she is on', async () => {
    expect(await run({ n: 1, answer: 'grandfather' })).toMatchObject({ right: true, correct_answer: 'grandfather' });
    const wrong = await run({ n: 2, answer: 'I choose uncle' });
    expect(wrong).toMatchObject({ right: false, her_answer: 'uncle', correct_answer: 'aunt', options: ['aunt', 'uncle'] });
    expect(String(wrong.next)).toMatch(/每个选项/);
    expect(String(wrong.next)).toMatch(/简单的英语/);
  });
  it('no key or no answer: never a verdict', async () => {
    expect(await run({ n: 3, answer: '7' })).toMatchObject({ checked: false });
    expect(await run({ n: 1, answer: '' })).toMatchObject({ checked: false });
  });
  it('an unknown question number falls back to the first; an unknown tool is an error result', async () => {
    expect(await run({ n: 9, answer: 'uncle' })).toMatchObject({ right: false, correct_answer: 'grandfather' });
    expect(await run({}, 'make_practice')).toHaveProperty('error');
  });
});
