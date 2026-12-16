import { it, expect } from 'vitest';
import { openDb } from '../store/db';
import { listAttempts } from './attempts';
import { recordReading } from './reading';
import { parseLesson, readPrompt } from '../brain/reading';

const sentence = 'I am Ben. This is my family photo. My father has a sister. Her name is Mary. Mary has a son, Jack. Jack is my ___.';
const lesson = { id: 'photo', ...parseLesson(JSON.stringify({ subject: 'english', questions: [{
  sentence, options: ['cousin','uncle','brother'], kind: 'choose', answer: 'cousin',
  keywords: [{word:'son',meaning:'儿子'}], meaning:'杰克是谁？', prompt:'谁？',
}] })) };

it('R77 keeps the first answer after help or a miss', () => {
  for (const help of ['', 'what does it mean?', "I don't understand", '什么意思']) {
    const db = openDb(':memory:');
    const save = (s: string) => recordReading(db, lesson, 1, s);
    save('请再读一遍');
    expect(listAttempts(db)).toEqual([]);
    if (help) {
      save(help);
      expect(listAttempts(db)[0].student).toBe('');
    }
    save('uncle');
    save('brother');
    save('cousin');
    expect(listAttempts(db)).toMatchObject([{ question: sentence, student:'uncle', correct:'cousin', right:false }]);
    db.close();
  }
});
it('R78 requires the complete passage', () => {
  expect(readPrompt('', '')).toContain('从第一句');
});
