import { expect, it } from 'vitest';
import { parseLesson } from './reading';
import { shortAnswerWord } from './short-answer';

const page = (sentence: string, answer: string) => parseLesson(JSON.stringify({ subject: 'english', questions: [{
  label: '1', kind: 'fill', sentence, options: [], meaning: '问你会不会，空里填什么？', prompt: '你试试？', answer, accepted: [answer], evidence: 'Can you swim? Yes, I',
  keywords: [{ word: 'Can', meaning: '能、会' }, { word: 'swim', meaning: '游泳' }],
}] })).questions[0];

it('takes the helper word of the question for a short Yes answer, not the wrong one the photo call wrote', { meta: { guards: ['R411.59'] } }, () => {
  const q = page('Can you swim? Yes, I ___.', 'do');
  expect(q.answer || q.unsureAnswer).toBe('can');
  expect(JSON.stringify(q)).not.toMatch(/"do"/);
  expect(q.keywords?.map((k) => k.word)).toEqual(['swim']);
});

it('changes no other answer', { meta: { guards: ['R411.60'] } }, () => {
  expect(shortAnswerWord('Do you like cats? Yes, I ___.', 'do')).toBe('do');
  expect(shortAnswerWord('Are you a boy? Yes, I ___.', 'am')).toBe('am');
  expect(shortAnswerWord('Can you swim? No, I ___.', "can't")).toBe("can't");
  expect(shortAnswerWord('Can you swim? Yes, I can ___.', 'swim')).toBe('swim');
});
