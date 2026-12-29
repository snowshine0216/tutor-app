import { describe, expect, it } from 'vitest';
import { askJudgingLesson as askLesson, parseLesson, readPrompt } from './reading';
import { fakeProvider } from './fake';

const item = { sentence: 'Mia likes oranges. What fruit does Mia like? ____', kind: 'fill', answer: 'orange', options: [], meaning: '米娅喜欢什么水果？', prompt: '你能试试吗？' };
const lesson = (count: number) => ({ id: 'completion', ...parseLesson(JSON.stringify({ subject: 'english', questions: Array.from({ length: count }, () => item) })) });
const good = 'Great job, "orange" is right! You finished all the questions!';
const noNotes = async () => '';
const deps = (replies: string[]) => ({ provider: fakeProvider(replies.map(reply => JSON.stringify({ reply }))), effort: 'off' as const, now: () => new Date(0), record() {} });

describe('F8 completed reading responses', () => {
  it('rejects next and comprehension invitations on final, rotated and single items', { meta: { guards: ['R139.1'] } }, async () => {
    for (const [count, n, order] of [[2, 2, [1, 2]], [2, 1, [2, 1]], [1, 1, [1]]] as const) {
      for (const bad of ['Great job! Shall we do the next one?', 'Great job! Do you understand?', '答对了！听懂了吗？', '答对了！要做下一题吗？', 'Great job! Tell me if you understand.', 'Great job! Let us do the next question.', 'Great job! Shall we continue.', '答对了！再做一道题吧。', 'Great job! Try one more.', 'Great job! Would you like to keep going.', '答对啦！我们接着练习吧。', 'Great job! Tell me if that makes sense.']) {
        const d = deps([bad, good]);
        expect(await askLesson(d, { lesson: lesson(count), turns: [] }, 'Orange', noNotes, n, order), bad).toEqual({ reply: good });
        expect(d.provider.calls).toHaveLength(0);
      }
    }
  });

  it('owns final completion even when the provider offers an invalid invitation', { meta: { guards: ['R139.2'] } }, async () => {
    const d = deps(['Great job! Do you understand?']);
    const result = await askLesson(d, { lesson: lesson(1), turns: [] }, 'Orange', noNotes, 1);
    expect(result.reply).toMatch(/finished|完成|做完/);
    expect(result.reply).not.toMatch(/[?？]|understand|next|下一|懂/);
    expect(d.provider.calls).toHaveLength(0);
  });

  it('completes without a provider call and retains provider-backed intermediate teaching checks', { meta: { guards: ['R139.3', 'R143.1'] } }, async () => {
    const d = deps([good]);
    expect(await askLesson(d, { lesson: lesson(1), turns: [] }, 'Orange', noNotes, 1)).toEqual({ reply: good });
    expect(d.provider.calls).toHaveLength(0);
    const teach = deps(['Before means earlier. Do you understand?']);
    expect((await askLesson(teach, { lesson: lesson(1), turns: [] }, 'What does before mean?', noNotes, 1)).reply).toContain('Do you understand?');
    expect(teach.provider.calls).toHaveLength(1);
  });
});

it('F1 extraction distinguishes a two-word blank and a repeated spelling clue from independent blanks', () => {
  const prompt = readPrompt('');
  expect(prompt).toContain('Yes, ____ 和 Yes, I ____ 是不同的填空');
  expect(prompt).toContain('前者保留 I do 两个词');
  expect(prompt).toContain('属于同一个答案');
  expect(prompt).toContain('需要独立答案的多空题或开放填空给空字符串');
});
