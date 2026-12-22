import { OFF } from '../figures/feature';
// Shared fixture for the reading recorder tests.
import { needsHelp } from '../brain/reading-intent';
import { assessTurn, parseLesson, type KeyedLesson } from '../brain/reading';
import type { openDb } from '../store/db';
import { recordTurn } from './reading';

export const recordReading = (
  db: ReturnType<typeof openDb>, lesson: KeyedLesson, n: number, said?: string,
  _checked = false, now = new Date(), recorded?: Map<number, string>,
) => {
  const page = { lesson, turns: [], recorded };
  const assessment = assessTurn(page, said ?? '', n);
  return recordTurn(db, { feature: OFF, dataDir: '' }, page, n, said === undefined ? { kind: 'review' }
    : assessment.kind === 'verdict' ? { kind: 'answer', ...assessment.verdict }
    : { kind: needsHelp(said) ? 'help' : 'ignore' }, now);
};

export const sentence = 'I am Ben. This is my family photo. My father has a sister. Her name is Mary. Mary has a son, Jack. Jack is my ___.';
export const lesson = { id: 'photo', ...parseLesson(JSON.stringify({ subject: 'english', questions: [{
  sentence, options: ['cousin','uncle','brother'], kind: 'choose', answer: 'cousin',
  keywords: [{word:'son',meaning:'儿子'}], meaning:'杰克是谁？', prompt:'谁？',
}] })) };
