import { expect, it } from 'vitest';
import { parseLesson } from '../../../backend/src/brain/reading';
import { checkReadingRepairs, evidenceReading } from './reading-repair';

it('F1-F4 replay observes two-word answers, complete sets, short predicates and current pending actions', { meta: { guards: ['R140.2'] } }, () => {
  const lesson = { id: 'repair-eval', ...parseLesson(JSON.stringify(evidenceReading)) };
  expect(checkReadingRepairs(lesson).failures).toEqual([]);
});
