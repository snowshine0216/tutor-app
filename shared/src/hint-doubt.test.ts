// When it is not clear whether a word gives the answer, the hint goes (docs/SPEC-rubrics.md §7.4). A lost hint costs less than a leak.
import { expect, it } from 'vitest';
import { givesAnswer } from './hint';

const kept = (hints: readonly string[], answer: string, question: string) => hints.filter((hint) => !givesAnswer(hint, answer, question));
const LEFT = 'There are 5 birds. 4 fly away. How many are left?';

it('KEEP: "one" in a hint counts as 1 unless it clearly stands for a thing', { meta: { guards: ['R366.42'] } }, () => {
  const leaks = ['It is one.', "It's one.", 'So it is one.', 'The difference is one.', 'The missing number is one.', '5 minus 4 equals one.', 'You get one.',
    'Move one to the other row.', 'Give him one.', 'Write one.', 'Answer: one.', "There's one.", 'How many are left? One!', 'one and four make five', 'Is it one?', 'One.', 'One is the answer.', 'One is right.', 'Five take away four. One is left.'];
  expect(kept(leaks, '1', LEFT)).toEqual([]);
  const guides = ['Which one is smaller?', 'Look at the other one.', 'Count one by one.', 'Count one-by-one.', 'Look at each one.', 'Is this one bigger?', 'Look at the first one.'];
  expect(kept(guides, '1', LEFT)).toEqual(guides);
});

it('KEEP: a doubtful "one" in the question does not excuse the answer', () => {
  expect(kept(['There is 1 left.'], '1', 'Which one is right: 5 - 4 = ?')).toEqual([]);
  expect(kept(['There is 1 left.'], '1', 'Ming gives one to Hong. 5 - 4 = ?')).toEqual([]);
  expect(kept(['Take away the 1 bird.'], '1', 'There is 1 bird. 2 more come. How many now?')).toEqual(['Take away the 1 bird.']);
});

it('KEEP: any shares, piles or groups in the question end the two-parts exception', { meta: { guards: ['R366.43'] } }, () => {
  const hint = ['两部分是什么？要用加法还是减法？'];
  const questions = ['有 3 堆石子，搬走 1 堆，还剩多少？', '桌上有 5 份点心，吃了 3 份，还剩多少？', '把 5 个苹果分成两份，吃了 3 个，还剩几个？', '3 组小朋友走了 1 组，还剩几组？'];
  expect(questions.filter((question) => kept(hint, '2', question).length)).toEqual([]);
  expect(kept(hint, '2', '树上有 5 只鸟，飞走 3 只，还剩几只？')).toEqual(hint);
  expect(kept(['答案是两部分，要用加法还是减法？', '结果就是两部分，用加法还是减法？'], '2', '树上有 5 只鸟，飞走 3 只，还剩几只？')).toEqual([]);
});

it('KEEP: a longer English number is one number, not two', { meta: { guards: ['R366.44'] } }, () => {
  expect(kept(['There are 2 left.'], '2', 'Twenty-two birds. Twenty fly away. How many are left?')).toEqual([]);
  expect(kept(['There is 1 left.'], '1', 'Twenty one birds. Twenty fly away. How many are left?')).toEqual([]);
  expect(kept(['It is twenty-two.', 'It is twenty two.'], '22', '20 + 2 = ?')).toEqual([]);
  expect(kept(['It is thirty.', 'It is one hundred.'], '30', '20 + 10 = ?')).toEqual(['It is one hundred.']);
  expect(kept(['It is a hundred.', 'It is one hundred.'], '100', '90 + 10 = ?')).toEqual([]);
});

it('KEEP: equal parts are a count of parts, however they are described', { meta: { guards: ['R366.45'] } }, () => {
  const hints = ['5 可以分成 3 和 2。', '另一部分是 2。'];
  for (const question of ['把 5 分成两等份，行吗？', '把 5 分成 2 个相等的部分。', '把 5 分成两个不一样多的部分。', '把 5 分成两小堆。', 'Split 5 into 2 smaller groups.', 'Split 5 into two different parts.']) {
    expect({ question, kept: kept(hints, '2', question) }).toEqual({ question, kept: [] });
  }
});

it('KEEP: a question about times or steps ends the two-steps exception in any wording', { meta: { guards: ['R366.46'] } }, () => {
  const hint = ['先算什么？要算两步。'];
  expect(['How many more total times do you add?', '一共要加多少次？', '要跳 5 次，跳了 3 次，还要跳几次？'].filter((question) => kept(hint, '2', question).length)).toEqual([]);
  expect(kept(hint, '2', '5 只鸟飞走 3 只，还剩几只？')).toEqual(hint);
});
