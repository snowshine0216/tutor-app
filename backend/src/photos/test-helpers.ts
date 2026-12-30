import type { Conversation } from '../brain/reading';
import { OFF } from '../figures/feature';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { recordTurn } from '../memory/reading';
import { tryLinkPhotos } from './link';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { fakeProvider } from '../brain/fake';
import { fakeVoice } from '../voice/fake-provider';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';
import { seg } from '../figures/test-images';

export const gradeReply = (q = '8 + 5 =') => JSON.stringify({
  subject: 'math', title: '加法', items: [
    { n: 1, question: q, student_answer: '12', correct_answer: '13', is_correct: false, check: { kind: 'arith', expr: '8+5' } },
  ],
});

export const readReply = (sentence = 'Match the word.') => JSON.stringify({
  subject: 'english', sentence, keywords: [{ word: 'Match', meaning: '配对' }],
  meaning: '把单词和意思连起来。', prompt: '你想先看哪个词？', options: ['a. one', 'b. two'],
});

export const attemptOf = (over: Record<string, unknown> = {}) => ({
  source: 'homework' as const, subject: 'math' as const, skill: '加法',
  question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', ...over,
});

export const hashOf = (base64: string) => createHash('sha256').update(base64).digest('hex');

export const paddedJpeg = (bytesNeeded: number): Buffer => {
  const chunk = seg(0xfe, Buffer.alloc(60_000, 0x41));
  const count = Math.ceil(bytesNeeded / chunk.length);
  const head = Buffer.from([0xff, 0xd8]);
  const body = Buffer.concat(Array.from({ length: count }, () => chunk));
  const sof = seg(0xc0, Buffer.from([8, 0, 8, 0, 8, 1, 1, 0x11, 0]));
  const sos = seg(0xda, Buffer.from([1, 1, 0x00, 0, 63, 0]));
  return Buffer.concat([head, body, sof, sos, Buffer.from([0x00, 0xff, 0xd9])]);
};

export const photoFiles = (dataDir: string): string[] => {
  const dir = join(dataDir, 'photos');
  return existsSync(dir) ? readdirSync(dir).toSorted() : [];
};

export const writeTrace = (dataDir: string, name: string, bytes: Buffer): void => {
  const dir = join(dataDir, 'trace');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes);
};

export type World = {
  db: Db; app: FastifyInstance; dataDir: string;
  provider: ReturnType<typeof fakeProvider>;
  voice: ReturnType<typeof fakeVoice>;
  close: () => Promise<void>;
};

export const openPhotoWorld = async (replies: string[] = [gradeReply()], dataDir?: string): Promise<World> => {
  const config = testConfig({});
  const dir = dataDir ?? config.dataDir;
  const db = openDb(join(dir, 'tutor.db'));
  const provider = fakeProvider(replies);
  const voice = fakeVoice();
  const app = await buildServer({
    db, config: { ...config, dataDir: dir }, voice: () => voice.provider,
    brainFor: () => ({ provider, effort: 'off' }), pickBrain: () => ({ provider, effort: 'off' }),
  });
  return { db, app, dataDir: dir, provider, voice, close: async () => { await app.close(); db.close(); } };
};

export const reviewPhoto = (w: World, page: Conversation) => {
  const mistake = recordTurn(w.db, { feature: OFF, dataDir: w.dataDir }, page, 1, new Date());
  if (mistake && w.dataDir) tryLinkPhotos(w.db, w.dataDir);
  return { mistake };
};

export const seedRightPhoto = (w: World, lessonId: string, sentence: string, student: string, correct: string) => {
  const id = `reading-${lessonId}-1`;
  saveAttempts(w.db, [toAttempt({
    source: 'homework', subject: 'english', skill: '拍照读题',
    question: sentence, student, correct, right: true, err: 'help',
  }, new Date(), id)]);
  w.db.prepare('INSERT INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(id, id);
  if (w.dataDir) tryLinkPhotos(w.db, w.dataDir);
};
