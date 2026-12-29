import { expect, it } from 'vitest';
import { parseLesson } from '../../brain/reading';
import { readingKit as kitFor } from './reading';

const readingKit = (lesson: Parameters<typeof kitFor>[0], options?: Parameters<typeof kitFor>[1]) =>
  kitFor(lesson, { ...options, judgeAnswers: true });

const prompts = [
  ['Complete the dialogue. A: Is Tom mean? B: No, he is not. He is ____. He shares his toys with me.', 'kind', 'Kind.'],
  ['Complete the dialogue. A: May I have some more soup, please? B: ____, here you are.', 'Sure', 'Sure.'],
  ["Read: Ben comes home late. He is hungry. He says, 'I like chicken, dumplings and corn.' What does Ben like?", 'chicken, dumplings and corn', '他喜欢用英语，he like chicken 的，he likes。 he likes chicken dumplings and corn。'],
  ['Fill in the blank. How many fingers do you have? I have ten ____.', 'fingers', '脚趾头，手指头，丘比的 i have ten fingers。'],
  ["Read: Lily is in the garden. She falls down. Her knee hurts. Dad puts a bandage on it. What does Dad put on Lily’s knee?", 'bandage', '听话，不是搭的铺子，什么美团？你回答是什么？ Bandage。'],
];
const lesson = { id: 'context', ...parseLesson(JSON.stringify({ subject: 'english', questions:
  prompts.map(([sentence, answer]) => ({ sentence, answer, kind: 'fill', meaning: '题目', prompt: '回答吗？' })),
})) };

it.each(prompts.map(([, key, said], i) => ({ n: i + 1, key, said })))('checks $key in the spoken turn and tool', async ({ n, said }) => {
  const kit = () => readingKit(lesson, { focus: () => n, autoNext: true });
  const turn = kit().resolveTurn(said!, n);
  expect(turn).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Great job') });
  const [result] = await kit().run([{ callId: 'answer', name: 'check_answer', args: { n, answer: said } }]);
  expect(result.output).toMatchObject({ checked: true, right: true });
});

it('interprets Sure according to the current prompt', { meta: { guards: ['R148.2'] } }, () => {
  const kit = readingKit(lesson, { focus: () => 2, autoNext: true });
  expect(kit.resolveTurn('Sure, here you are, 对吗？', 2)).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Great job') });
  kit.noteAudioDone();
  expect(kit.resolveTurn('Sure.', 2)).toMatchObject({ kind: 'advance', nextN: 3 });
});

it('asks for a complete list on a partial answer', { meta: { guards: ['R149.2'] } }, () => {
  const kit = readingKit(lesson, { focus: () => 3 });
  expect(kit.resolveTurn('chicken and corn', 3)).toMatchObject({ kind: 'reply', speak: expect.stringMatching(/all three|all the/i) });
});

it('keeps grounded positive responses available when the reader omitted its key', { meta: { guards: ['R148.1'] } }, () => {
  for (const [sentence, , said] of prompts) {
    const question = { kind: 'fill', sentence: sentence!.replace(/\?$/, '? ____'), meaning: '题目', prompt: '回答吗？' };
    const page = { id: 'omitted', ...parseLesson(JSON.stringify({ subject: 'english', questions: [question] })) };
    expect(readingKit(page).resolveTurn(said!, 1), sentence).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Great job') });
  }
});
