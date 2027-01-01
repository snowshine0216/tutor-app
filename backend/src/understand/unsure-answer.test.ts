import { expect, it } from 'vitest';
import { parseLesson, publicLesson } from '../brain/reading';
import { understandSessions } from './session';

const lesson = () => parseLesson(JSON.stringify({ subject: 'english', questions: [{
  label: '3', kind: 'fill', sentence: 'The cat is on the bed. Where is the cat?', options: [], meaning: '先说猫在哪里，再问你猫在哪里。', prompt: '你试试？',
  answer: 'on the bed', keywords: [{ word: 'on the bed', meaning: '在床上' }, { word: 'bed', meaning: '床' }, { word: 'Where', meaning: '在哪里' }],
}] }));

it('never opens with the answer the photo call was not sure enough about to mark with', { meta: { guards: ['R411.50'] } }, async () => {
  const read = { ...lesson(), id: 'l1' };
  expect(read.questions[0]).toMatchObject({ answer: '', unsureAnswer: 'on the bed' });
  const sessions = understandSessions(() => { throw new Error('no model call expected'); });
  const turn = await sessions.start({ lesson: read }, 1);
  expect(JSON.stringify(turn)).toContain('bed 床');
  expect(JSON.stringify(turn)).not.toMatch(/on the bed 在床上|unsureAnswer/);
});

it('keeps the unsure answer on the server', { meta: { guards: ['R411.51'] } }, () => {
  expect(JSON.stringify(publicLesson({ ...lesson(), id: 'l1' }))).not.toContain('unsureAnswer');
});
