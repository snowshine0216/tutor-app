import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { OFF } from '../figures/feature';
import { listAttempts, localDay } from '../memory/attempts';
import { recordTurn } from '../memory/reading';
import { fakeProvider } from '../brain/fake';
import { b64, jpeg } from '../figures/test-images';
import { testConfig } from '../test-config';
import { readingPage } from './reading-test-helper';
import { ENGLISH } from './reading-notes-fixtures';

const reviewOnce = (db: Db, page: ReturnType<typeof readingPage>, n: number) =>
  recordTurn(db, { feature: OFF, dataDir: '' }, page, n);

const tempDirs: string[] = [];
afterEach(() => { tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })); });

const QUESTION = ENGLISH.questions[0].sentence;
const ANSWER = ENGLISH.questions[0].answer;
const SHEET = { ...ENGLISH, questions: [ENGLISH.questions[0]] };
const ADDED_DAY = '2026-12-20';

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-f36-'));
  tempDirs.push(dataDir);
  const db = openDb(':memory:');
  const provider = fakeProvider([JSON.stringify(SHEET), JSON.stringify(SHEET)]);
  const config = testConfig({ dataDir });
  const app = await buildServer({ db, config, brainFor: () => ({ provider, effort: 'off' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, app, dataDir, close: async () => { await app.close(); db.close(); } };
};
type World = Awaited<ReturnType<typeof makeWorld>>;

const addEnglishMistake = async (w: World) => {
  const id = randomUUID();
  const res = await w.app.inject({
    method: 'POST', url: '/api/attempts/added',
    payload: { id, kind: 'wrong', subject: 'english', day: ADDED_DAY, question: QUESTION, student: 'wrong-added', correct: ANSWER, err: 'careless', topics: [] },
  });
  expect(res.statusCode).toBe(200);
  const up = await w.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image: b64(jpeg(16, 16)), mime: 'image/jpeg' } });
  expect(up.statusCode).toBe(200);
  return id;
};

const addedSnapshot = (db: Db, id: string) => ({
  row: db.prepare('SELECT day, ts, student, correct, is_right, err, skill, source FROM attempts WHERE id=?').get(id),
  stats: db.prepare('SELECT fail_count FROM attempt_stats WHERE id=?').get(id) ?? null,
  photo: db.prepare('SELECT file FROM attempt_photos WHERE attempt_id=?').get(id) ?? null,
  review: db.prepare('SELECT attempt_id FROM attempt_reviews WHERE attempt_id=?').get(id) ?? null,
});

const homeworkRowsOf = (db: Db) =>
  listAttempts(db, OFF, Number.MAX_SAFE_INTEGER)
    .filter((a) => !a.added)
    .map(({ source, subject, question, student, correct, right, err, failCount, manual, day }) => ({ source, subject, question, student, correct, right, err, failCount, manual, day }));

const tapReview = async (w: World) => {
  const { id } = (await w.app.inject({ method: 'POST', url: '/api/read', payload: { image: 'photo' } })).json();
  const res = await w.app.inject({ method: 'POST', url: '/api/read/review', payload: { id, n: 1 } });
  expect(res.statusCode).toBe(200);
  return res.json();
};

const checkReviewRoute = async () => {
  const withAdded = await makeWorld();
  const control = await makeWorld();
  try {
    const addedId = await addEnglishMistake(withAdded);
    const before = addedSnapshot(withAdded.db, addedId);
    const [resWith, resCtrl] = [await tapReview(withAdded), await tapReview(control)];
    expect(resWith.mistake).toEqual(resCtrl.mistake);
    expect(resWith.mistake).toMatchObject({ status: 'review', updated: false, failCount: 1 });
    expect(addedSnapshot(withAdded.db, addedId)).toEqual(before);
    expect(homeworkRowsOf(withAdded.db)).toEqual(homeworkRowsOf(control.db));
    expect(homeworkRowsOf(withAdded.db)).toMatchObject([{ source: 'homework', day: localDay(new Date()), failCount: 1, err: 'review', manual: true }]);
  } finally { await Promise.all([withAdded.close(), control.close()]); }
};

const checkReviewTwice = async () => {
  const withAdded = await makeWorld();
  const control = await makeWorld();
  try {
    const addedId = await addEnglishMistake(withAdded);
    const before = addedSnapshot(withAdded.db, addedId);
    const p1 = readingPage(SHEET, 'lesson-1'), p2 = readingPage(SHEET, 'lesson-2');
    const c1 = readingPage(SHEET, 'lesson-1'), c2 = readingPage(SHEET, 'lesson-2');
    reviewOnce(withAdded.db, p1, 1);
    reviewOnce(control.db, c1, 1);
    expect(homeworkRowsOf(withAdded.db)).toEqual(homeworkRowsOf(control.db));
    reviewOnce(withAdded.db, p2, 1);
    reviewOnce(control.db, c2, 1);
    expect(homeworkRowsOf(withAdded.db)).toEqual(homeworkRowsOf(control.db));
    expect(homeworkRowsOf(withAdded.db)).toMatchObject([{ source: 'homework', student: '', failCount: 2, right: false, err: 'review' }]);
    expect(addedSnapshot(withAdded.db, addedId)).toEqual(before);
  } finally { await Promise.all([withAdded.close(), control.close()]); }
};

describe('T157 F157.36 added questions never match reading prior mistakes', () => {
  it('review route ignores an added mistake and keeps it untouched', { meta: { guards: ['R394.44'] } }, async () => {
    await checkReviewRoute();
  });

  it('recordTurn ignores an added mistake while matching homework rows', { meta: { guards: ['R394.45'] } }, async () => {
    await checkReviewTwice();
  });
});
