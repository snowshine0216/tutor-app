import { expect, it } from 'vitest';
import { parseLesson, publicLesson, readPrompt } from './reading';

const passage = (label: string) => ({ label, sentence: 'Read: Story ' + label, meaning: '阅读', prompt: 'Who?' });
const read = (labels: string[], extracted: string[]) => parseLesson(JSON.stringify({
  subject: 'english', visibleLabels: labels, questions: extracted.map(passage),
}));

it('rejects missing, duplicated and reordered passages against the visible inventory', { meta: { guards: ['R146.1'] } }, () => {
  for (const first of [1, 19, 91]) {
    const labels = [String(first), String(first + 1)];
    for (const broken of [labels.slice(0, 1), [labels[0], labels[0]], [...labels].reverse()]) {
      expect(() => read(labels, broken)).toThrow();
    }
  }
  expect(readPrompt('', '')).toContain('visibleLabels');
});

it('preserves nonconsecutive paper labels separately from internal positions', () => {
  for (const labels of [['20'], ['19','20'], ['19','25'], ['2(1)','2(2)']]) {
    const result = publicLesson({ ...read(labels, labels), id: 'photo' });
    expect(result.questions.map(q => [q.n, q.label])).toEqual(labels.map((label,i) => [i+1,label]));
    expect(result).not.toHaveProperty('visibleLabels');
  }
});
