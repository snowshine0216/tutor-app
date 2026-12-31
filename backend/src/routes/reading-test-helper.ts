// Minimal reading lesson page helper for backend tests.
import { parseLesson, type Conversation } from '../brain/reading';

export const readingPage = (sheet: object | string, id = 'historical'): Conversation => ({
  lesson: { ...parseLesson(typeof sheet === 'string' ? sheet : JSON.stringify(sheet)), id },
  recorded: new Map(),
});
