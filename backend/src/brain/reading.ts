import { createHash } from 'node:crypto';
import { newId, type BrainDeps } from './call';
import { readPrompt } from './reading-prompt';
import type { KeyedLesson } from './reading-parse';
import { lessonParser } from './reading-retry';
import type { ImageInput } from './types';
import { callPhoto } from './photo-call';

export { parseLesson } from './reading-parse';
export type { KeyedLesson, KeyedQuestion } from './reading-parse';
export { publicLesson } from './public-lesson';
export { readPrompt } from './reading-prompt';

const READ_ANSWER_TOKENS = 16384;

export const readLesson = async (d: BrainDeps, image: ImageInput, focus: string): Promise<KeyedLesson> => {
  const id = newId();
  // Use configured effort (e.g. low) for full-page reading so dense multi-question worksheets do not drop later questions.
  const request = { prompt: readPrompt(focus, d.figures, d.profile), images: [image], answerTokens: READ_ANSWER_TOKENS };
  const result = await callPhoto(d, request, { purpose: 'read', ref: id }, lessonParser(Boolean(d.figures)));
  return { ...result, id, ...(d.figures ? { source: createHash('sha256').update(Buffer.from(image.base64, 'base64')).digest('hex') } : {}) };
};

export type Conversation = { lesson: KeyedLesson; recorded?: Map<number, string> };

const NOTES_REPLY = {
  none: { en: 'This page has only key points and no questions. Take a photo of the next page to see the questions!', zh: '这一页只有知识点，没有题目。拍下一页看看题目吧！' },
  unread: { en: 'I can see the key points, but I could not read a question. Take a closer photo of it!', zh: '知识点我看到了，还有题目没读清楚。拍近一点再拍一张吧！' },
};
export const notesOnlyReply = ({ subject, skipped }: Pick<KeyedLesson, 'subject' | 'skipped'>) =>
  NOTES_REPLY[skipped?.length ? 'unread' : 'none'][subject === 'english' ? 'en' : 'zh'];
