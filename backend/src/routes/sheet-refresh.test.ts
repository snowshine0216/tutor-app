import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { recordTurn } from '../memory/reading';
import { parseLesson } from '../brain/reading';
import { collectJudgingRelay, judgingPage } from './reading-judging-fixture';
import {
  Q1, Q2, Q3, Q4, openRefreshWorld, readLessonId, readReply, reviewQuestion, rowsOf, setDay, summaryOf, type RefreshWorld,
} from './sheet-refresh-helpers';

let w: RefreshWorld | undefined;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(async () => { await w?.close(); w = undefined; vi.useRealTimers(); });

const mathLesson = (id: string, sentence: string, answer: string) => ({
  id, ...parseLesson(readReply([{ sentence, answer }])),
});

const refreshViaVoice = async (world: RefreshWorld, id: string, sentence: string, answer: string, userText: string) => {
  const sheet = {
    subject: 'math',
    questions: [{ label: '1', kind: 'fill', sentence, options: [], answer, check: { kind: 'arith', expr: '15-7' }, meaning: '算一算', prompt: '等于几？' }],
  };
  const page = judgingPage(sheet, id);
  const { relay, received } = await collectJudgingRelay(world.db, world.voice, page, { at: 1, autoNext: true });
  try {
    world.voice.emit().userText?.(userText, true);
    await new Promise((r) => setTimeout(r, 15));
    return received;
  } finally { await relay.onClose(); }
};

const checkAllRefreshed = async () => {
  const wAll = await openRefreshWorld([
    readReply([{ sentence: Q1.question, answer: Q1.correct }]),
    readReply([{ sentence: Q3.question, answer: Q3.correct }]),
  ]);
  try {
    vi.setSystemTime(setDay(2026, 12, 10));
    await wAll.post('/api/attempts', { attempts: [Q1, Q3] });
    vi.setSystemTime(setDay(2026, 12, 11));
    await reviewQuestion(wAll, Q1.question, Q1.correct);
    vi.setSystemTime(setDay(2026, 12, 12));
    await reviewQuestion(wAll, Q3.question, Q3.correct);
    const allRows = await rowsOf(wAll);
    expect(allRows.total).toBe(2);
    expect(allRows.rows.map((r) => [r.question, r.day])).toEqual([[Q3.question, '2026-12-12'], [Q1.question, '2026-12-11']]);
  } finally { await wAll.close(); }
};

it('SHEET: reading one, two or all wrong questions again via /api/read/review hides no other sheet row', { meta: { guards: ['R398.1'] } }, async () => {
  vi.setSystemTime(setDay(2026, 12, 10));
  w = await openRefreshWorld([
    readReply([{ sentence: Q1.question, answer: Q1.correct }]),
    readReply([{ sentence: Q3.question, answer: Q3.correct }]),
  ]);
  expect((await w.post('/api/attempts', { attempts: [Q1, Q2, Q3] })).statusCode).toBe(200);
  vi.setSystemTime(setDay(2026, 12, 11));
  await reviewQuestion(w, Q1.question, Q1.correct);
  expect((await rowsOf(w)).total).toBe(3);
  expect((await rowsOf(w)).rows.find((r) => r.question === Q1.question)).toMatchObject({ day: '2026-12-11', failCount: 2, err: 'review' });
  vi.setSystemTime(setDay(2026, 12, 12));
  await reviewQuestion(w, Q3.question, Q3.correct);
  expect((await rowsOf(w)).total).toBe(3);
  expect((await summaryOf(w)).bySkill.map((s) => [s.skill, s.n, s.ok]).sort()).toEqual([['减法', 1, 0], ['加法', 2, 1]]);
  await checkAllRefreshed();
});

const assertVoiceRefreshed = async (wMulti: RefreshWorld, received: Record<string, unknown>[]) => {
  expect(received.some((m) => m.type === 'mistakeSaved' && m.updated === true)).toBe(true);
  const multiRows = await rowsOf(wMulti);
  expect([multiRows.total, (await summaryOf(wMulti)).total]).toEqual([4, 4]);
  const q3Row = multiRows.rows.find((r) => r.question === Q3.question);
  expect(q3Row).toMatchObject({ day: '2026-12-12', failCount: 2 });
  expect(wMulti.db.prepare('SELECT ts FROM attempt_checks WHERE attempt_id = ?').get(String(q3Row?.id)))
    .toEqual({ ts: setDay(2026, 12, 10).getTime() });
};

const checkMultiActions = async () => {
  const wMulti = await openRefreshWorld([], { TUTOR_FOLLOWUP_ENABLED: '1' });
  try {
    vi.setSystemTime(setDay(2026, 12, 10));
    await wMulti.post('/api/attempts', { attempts: [Q1, Q2, Q3, Q4] });
    const ctx = (id: string, sentence: string, answer: string) => ({ lesson: mathLesson(id, sentence, answer), turns: [], recorded: new Map(), solved: new Map() });
    const store = { dataDir: '', feature: wMulti.figures };
    vi.setSystemTime(setDay(2026, 12, 11));
    recordTurn(wMulti.db, store, ctx('r1', Q1.question, Q1.correct), 1, { kind: 'answer', answer: '11', right: false }, new Date());
    recordTurn(wMulti.db, store, ctx('r2', Q3.question, Q3.correct), 1, { kind: 'answer', answer: '8', right: true }, new Date());
    recordTurn(wMulti.db, store, ctx('r3', Q3.question, Q3.correct), 1, { kind: 'help' }, new Date());
    vi.setSystemTime(setDay(2026, 12, 12));
    recordTurn(wMulti.db, store, ctx('r4', Q4.question, Q4.correct), 1, { kind: 'review' }, new Date());
    await assertVoiceRefreshed(wMulti, await refreshViaVoice(wMulti, 'v1', Q3.question, Q3.correct, '10'));
  } finally { await wMulti.close(); }
};

it('SHEET: reading again handles one-question sheets, wrong/blank/right/help/review by tap and voice, and follow-ups on/off', { meta: { guards: ['R398.2'] } }, async () => {
  vi.setSystemTime(setDay(2026, 12, 10));
  w = await openRefreshWorld([readReply([{ sentence: Q1.question, answer: Q1.correct }])], { TUTOR_FOLLOWUP_ENABLED: '0' });
  await w.post('/api/attempts', { attempts: [Q1] });
  vi.setSystemTime(setDay(2026, 12, 11));
  await reviewQuestion(w, Q1.question, Q1.correct);
  expect((await rowsOf(w)).rows).toMatchObject([{ question: Q1.question, day: '2026-12-11', failCount: 2, err: 'review' }]);
  await checkMultiActions();
});

const checkEarlierAllRefreshed = async () => {
  const wOld = await openRefreshWorld([
    readReply([{ sentence: Q1.question, answer: Q1.correct }]),
    readReply([{ sentence: Q3.question, answer: Q3.correct }]),
  ]);
  try {
    vi.setSystemTime(setDay(2026, 12, 10));
    await wOld.post('/api/attempts', { attempts: [Q1, Q3] });
    vi.setSystemTime(setDay(2026, 12, 11));
    await reviewQuestion(wOld, Q1.question, Q1.correct);
    vi.setSystemTime(setDay(2026, 12, 12));
    await reviewQuestion(wOld, Q3.question, Q3.correct);
    vi.setSystemTime(setDay(2026, 12, 13));
    await wOld.post('/api/attempts', { attempts: [{ ...Q1, right: true, student: '13', err: '' }, Q2, Q3] });
    expect((await rowsOf(wOld)).total).toBe(3);
    expect((await rowsOf(wOld)).rows.every((r) => r.day === '2026-12-13')).toBe(true);
    expect(await readLessonId(wOld)).toBeTruthy();
  } finally { await wOld.close(); }
};

const checkRefreshThenRecheck = async (world: RefreshWorld) => {
  vi.setSystemTime(setDay(2026, 12, 10));
  await world.post('/api/attempts', { attempts: [Q1, Q2, Q3] });
  vi.setSystemTime(setDay(2026, 12, 11));
  await reviewQuestion(world, Q1.question, Q1.correct);
  vi.setSystemTime(setDay(2026, 12, 12));
  await world.post('/api/attempts', { attempts: [{ ...Q1, student: '13', right: true, err: '' }, Q2, Q3] });
  const after = await rowsOf(world);
  expect(after.total).toBe(3);
  expect(after.rows.every((r) => r.day === '2026-12-12')).toBe(true);
  expect((await summaryOf(world)).total).toBe(3);
};

it('RECHECK: check-refresh-check, check-check-refresh, D64 double save and refreshed earlier checks count each question once', { meta: { guards: ['R398.3'] } }, async () => {
  w = await openRefreshWorld([
    readReply([{ sentence: Q1.question, answer: Q1.correct }]),
    readReply([{ sentence: Q1.question, answer: Q1.correct }]),
    readReply([{ sentence: Q3.question, answer: Q3.correct }]),
  ]);
  await checkRefreshThenRecheck(w);
  vi.setSystemTime(setDay(2026, 12, 13));
  await w.post('/api/attempts', { attempts: [Q1, Q2, Q3] });
  vi.setSystemTime(setDay(2026, 12, 14));
  await reviewQuestion(w, Q1.question, Q1.correct);
  const after = await rowsOf(w);
  expect(after.total).toBe(3);
  expect(after.rows.find((r) => r.question === Q1.question)).toMatchObject({ day: '2026-12-14', failCount: 2 });
  expect(after.rows.filter((r) => r.question !== Q1.question).every((r) => r.day === '2026-12-13')).toBe(true);
  await checkEarlierAllRefreshed();
});
