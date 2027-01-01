import { expect, it } from 'vitest';
import { withoutRepeatedQuestions } from './repeat';

const before = [{ role: 'tutor' as const, text: '“飞走”就是小鸟离开啦！那现在树上的小鸟是变多了还是变少了呢？' }];

it('leaves out a question the tutor already asked and keeps the answer', { meta: { guards: ['R411.39'] } }, () => {
  const again = '“飞走”合起来就是拍拍翅膀离开啦！那现在树上的小鸟是变多了还是变少了呢？';
  expect(withoutRepeatedQuestions(again, before, '“飞”是什么意思')).toBe('“飞走”合起来就是拍拍翅膀离开啦！');
  expect(withoutRepeatedQuestions('它们飞远啦。再想想，那现在树上的小鸟是变多了还是变少了呢？', before, '嗯')).toBe('它们飞远啦。');
  expect(withoutRepeatedQuestions('你会拍手吗？', before, '好')).toBe('你会拍手吗？');
});

it('keeps the question when she asks to hear it again, or when nothing else is left', { meta: { guards: ['R411.40'] } }, () => {
  const same = '那现在树上的小鸟是变多了还是变少了呢？';
  expect(withoutRepeatedQuestions(`好的。${same}`, before, '再说一遍')).toBe(`好的。${same}`);
  expect(withoutRepeatedQuestions(same, before, '嗯')).toBe(same);
});
