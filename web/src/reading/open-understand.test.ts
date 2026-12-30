import { expect, it } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { readSteps, spokenQuestion, voiceNext } from './steps';

const math: LessonQuestion = {
  n: 1, sentence: 'There are 13 birds. 5 fly away. How many are left?',
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', prompt: '你能试试吗？', keywords: [], options: [],
};

it('opens maths in English with the printed English and no translation', { meta: { guards: ['R401.25'] } }, () => {
  const lesson: Lesson = { id: 'm', subject: 'math', questions: [math] };
  expect(readSteps(lesson)).toEqual([{ kind: 'question', q: 0 }]);
  expect(spokenQuestion(math, 'math')).toBe(math.sentence);
  expect(spokenQuestion(math, 'math')).not.toContain(math.meaning);
  expect(voiceNext(math, true, 'math')).toContain('There are 13 birds');
  expect(voiceNext(math, true, 'math')).not.toContain(math.meaning);
});

it('keeps one question step so 下一题 and 上一步 still move by question', { meta: { guards: ['R401.26'] } }, () => {
  const english: Lesson = { id: 'e', subject: 'english', questions: [math, { ...math, n: 2 }] };
  expect(readSteps(english).map((s) => s.kind)).toEqual(['question', 'question']);
});
