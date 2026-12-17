import { describe, expect, it } from 'vitest';
import { readingKit } from './reading';
import { parseLesson, type KeyedLesson } from '../../brain/reading';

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
  it('R76 (D71): a teacher-right 太阳 on a 语文 fill-in is never marked wrong against the model\'s 时间', async () => {
    const yuwen: KeyedLesson = { id: 'y', ...parseLesson(JSON.stringify({ subject: 'chinese', questions: [{
      n: 4, label: '4(1)', sentence: '“明、晚、昨、春”都含有“日”字，意思都和___有关。', options: [], keywords: [], kind: 'fill',
      meaning: '日字旁的字和什么有关', prompt: '你觉得是什么？', answer: '时间',
    }] })) };
    const out = (await readingKit(yuwen).run([{ callId: 'c', name: 'check_answer', args: { n: 1, answer: '太阳' } }]))[0].output;
    expect(out).toMatchObject({ checked: false });
    expect(String((out as Record<string, unknown>).next)).toMatch(/填空[^\n]*不要说对或错[^\n]*怎么想/);
  });
  it('D71: n is the position, not the paper label', () => {
    expect(JSON.stringify(readingKit(lesson).specs[0].parameters)).toMatch(/第几道[^"]*不是 label/);
  });
  it('directAnswer responds concisely (<=2 sentences) when she says a bare option like "Yes, I am" without "对吗"', () => {
    const q5 = q(5, ["No, he isn't.", 'Yes, he is.', 'Yes, I am.'], "No, he isn't.");
    const l: KeyedLesson = { id: 'e', subject: 'english', questions: [q5] };
    const saved: Array<[number, string]> = [];
    const kit = readingKit(l, (n, answer) => saved.push([n, answer]));
    const reply = kit.directAnswer?.('Yes, I am', 5);
    expect(reply).toBeDefined();
    expect(reply).toContain("No, he isn't.");
    expect(reply).toContain('Do you understand?');
    expect(saved).toEqual([[5, 'Yes, I am.']]);
  });
  it('autoAdvance moves to the next question on pure "Yes" after "Shall we do the next one?" but NEVER on an option answer like "Yes, I am"', () => {
    const q5 = q(5, ["No, he isn't.", 'Yes, he is.', 'Yes, I am.'], "No, he isn't.");
    const q6 = q(6, ['Yes, I do.', 'Yes, I am.', "No, I don't."], 'Yes, I do.');
    const l: KeyedLesson = { id: 'e', subject: 'english', questions: [q5, q6] };
    const kit = readingKit(l, { autoNext: true, focus: () => 5 });
    expect(kit.specs.map((s) => s.name)).toEqual(['check_answer', 'next_question']);
    expect(kit.autoAdvance?.('Yes, I am', 5, 'Great job! Shall we do the next one?')).toBeUndefined();
    expect(kit.autoAdvance?.('Yes', 5, 'What is your answer?')).toBeUndefined();
    const adv = kit.autoAdvance?.('Yes', 5, 'Great job! Shall we do the next one?');
    expect(adv?.nextN).toBe(6);
    expect(adv?.speak).toContain('Question 6');
  });
  it('exposes make_video tool when video option is enabled and emits show video event', async () => {
    const shown: object[] = [];
    const kit = readingKit(lesson, {
      video: async () => ({ taskId: 'v1', status: 'PENDING', estimateCny: 1.5 }),
      show: (m) => shown.push(m),
    });
    expect(kit.specs.map((s) => s.name)).toEqual(['check_answer', 'make_video']);
    const [res] = await kit.run([{ callId: 'v', name: 'make_video', args: { topic: 'Explain uncle vs aunt' } }]);
    expect(res.output).toMatchObject({ started: true, taskId: 'v1' });
    expect(shown).toContainEqual(expect.objectContaining({ type: 'show', view: 'video', topic: 'Explain uncle vs aunt' }));
  });
});
