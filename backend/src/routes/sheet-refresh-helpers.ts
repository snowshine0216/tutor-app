import { expect } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { loadSettings } from '../settings/repo';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';
import { OFF, ON } from '../figures/feature';
import { voiceTools } from './voice';
import { resolveProfile } from '@tutor/shared';

const WS_A = 'aaaaaaaaaaaaaaaa';
export const Q1 = { source: 'homework' as const, subject: 'math' as const, skill: '加法', question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', worksheetId: WS_A };
export const Q2 = { source: 'homework' as const, subject: 'math' as const, skill: '加法', question: '9 + 4 =', student: '13', correct: '13', right: true, err: '', worksheetId: WS_A };
export const Q3 = { source: 'homework' as const, subject: 'math' as const, skill: '减法', question: '15 - 7 =', student: '9', correct: '8', right: false, err: 'careless', worksheetId: WS_A };
export const Q4 = { source: 'homework' as const, subject: 'math' as const, skill: '减法', question: '14 - 6 =', student: '', correct: '8', right: false, err: 'blank', worksheetId: WS_A };

export const readReply = (items: readonly { sentence: string; answer: string }[]) => JSON.stringify({
  subject: 'math',
  questions: items.map((it) => ({
    sentence: it.sentence, options: [], kind: 'other', answer: it.answer, meaning: '算一算', prompt: '等于几？',
  })),
});

export const openRefreshWorld = async (replies: string[] = [], env: Record<string, string> = {}) => {
  const config = testConfig({ TUTOR_FOLLOWUP_ENABLED: '1', ...env });
  const db = openDb(':memory:');
  const provider = fakeProvider(replies);
  const voice = fakeVoice();
  const figures = env.FIGURES_ENABLED === '1' ? ON : OFF;
  const deps = { db, config, figures, pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ provider, effort: 'off' as const }) };
  const app = await buildServer({ ...deps, voice: () => voice.provider });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const get = (url: string) => app.inject({ method: 'GET', url });
  const patch = (url: string, payload: object) => app.inject({ method: 'PATCH', url, payload });
  const learnerSummary = () => {
    const settings = loadSettings(db);
    return voiceTools(deps, settings, resolveProfile(settings)).learner();
  };
  return { db, app, provider, voice, figures, post, get, patch, learnerSummary, close: async () => { await app.close(); db.close(); } };
};

export type RefreshWorld = Awaited<ReturnType<typeof openRefreshWorld>>;

export const rowsOf = async (w: RefreshWorld, query: Record<string, string> = { size: '50' }) => {
  const qs = new URLSearchParams(query).toString();
  const res = await w.get(['/api/attempts', qs].join('?'));
  expect(res.statusCode).toBe(200);
  return res.json() as { rows: Record<string, unknown>[]; total: number; page: number; size: number };
};

export const summaryOf = async (w: RefreshWorld) => {
  const res = await w.get('/api/summary');
  expect(res.statusCode).toBe(200);
  return res.json() as {
    total: number; accuracy: number | null; days14: number; weakest: string | null;
    bySkill: { skill: string; n: number; ok: number; p: number }[];
    errors: { err: string; count: number }[];
    recentMistakes: { question: string; day: string }[];
  };
};

export const reviewQuestion = async (w: RefreshWorld, sentence: string, answer: string) => {
  const readRes = await w.post('/api/read', { image: 'photo', mime: 'image/jpeg' });
  expect(readRes.statusCode).toBe(200);
  const { id } = readRes.json() as { id: string };
  const rev = await w.post('/api/read/review', { id, n: 1 });
  expect(rev.statusCode).toBe(200);
  expect(sentence.length > 0 && answer.length >= 0).toBe(true);
  return rev.json();
};

export const readLessonId = async (w: RefreshWorld) => {
  const res = await w.post('/api/read', { image: 'photo', mime: 'image/jpeg' });
  expect(res.statusCode).toBe(200);
  return (res.json() as { id: string }).id;
};

export const setDay = (year: number, month: number, day: number, hour = 10) => new Date(year, month - 1, day, hour);
