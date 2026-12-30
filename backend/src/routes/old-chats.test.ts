import { rmSync } from 'node:fs';
import { expect, it, onTestFinished } from 'vitest';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recordUsage } from '../usage/ledger';

type Db = ReturnType<typeof openDb>;
type App = Awaited<ReturnType<typeof buildServer>>;

const setup = async () => {
  const config = testConfig({});
  const db = openDb(':memory:');
  const app = await buildServer({
    config, db,
    brainFor: () => ({ missing: 'X' }),
    pickBrain: () => ({ missing: 'X' }),
  });
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  return { app, db };
};

const seedVoiceAndFollowup = (db: Db, ts: number) => {
  recordUsage(db, {
    ts, kind: 'voice', provider: 'doubao', model: 'seeduplex-test', purpose: 'voice', ref: 'old-voice-session',
    inputTokens: 0, cachedInputTokens: 0, outputTokens: 0,
    inputAudioTokens: 120, cachedAudioTokens: 0, outputAudioTokens: 80,
    cost: 0.42, currency: 'CNY', ok: true,
    meta: { turns: [{ who: 'child', text: '这题怎么做？' }, { who: 'tutor', text: '我们先读一遍题目。' }] },
  });
  recordUsage(db, {
    ts: ts + 1, kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', purpose: 'read-followup', ref: 'old-lesson-1',
    inputTokens: 300, cachedInputTokens: 0, outputTokens: 60,
    cost: 0.05, currency: 'CNY', ok: true,
    meta: { prompt: 'old followup prompt', reply: '{"reply":"先看十位？"}' },
  });
};

const seedOldAttempt = (db: Db, now: Date) => {
  saveAttempts(db, [toAttempt({
    source: 'homework', subject: 'math', skill: '20以内的进位加法',
    question: '8 + 5 = ___', student: '12', correct: '13', right: false, err: 'wrong',
  }, now, 'old-chat-attempt')]);
};

const expectUsageRows = async (app: App) => {
  const costSummary = (await app.inject('/api/usage/summary?period=today')).json() as {
    child: { calls: number };
    byPurpose: { key: string; calls: number }[];
  };
  expect(costSummary.child.calls).toBe(2);
  expect(costSummary.byPurpose.map((p) => p.key).sort()).toEqual(['read-followup', 'voice']);
  const calls = (await app.inject('/api/usage/calls')).json() as { total: number; rows: { purpose: string }[] };
  expect(calls.total).toBe(2);
  expect(calls.rows.map((r) => r.purpose).sort()).toEqual(['read-followup', 'voice']);
  const facets = (await app.inject('/api/usage/facets')).json() as { purposes: string[] };
  expect(facets.purposes).toEqual(['read-followup', 'voice']);
};

const expectTraceAndSummary = async (app: App) => {
  const traces = (await app.inject('/api/trace')).json() as { rows: { id: number; purpose: string; hasPrompt: boolean }[] };
  const voiceRow = traces.rows.find((r) => r.purpose === 'voice')!;
  const followupRow = traces.rows.find((r) => r.purpose === 'read-followup')!;
  expect([voiceRow.hasPrompt, followupRow.hasPrompt]).toEqual([false, true]);
  const voiceDetail = (await app.inject(`/api/trace/${voiceRow.id}`)).json() as { turns: { who: string; text: string }[] };
  expect(voiceDetail.turns).toEqual([{ who: 'child', text: '这题怎么做？' }, { who: 'tutor', text: '我们先读一遍题目。' }]);
  const summary = (await app.inject('/api/summary')).json() as { total: number; bySkill: { skill: string; n: number; ok: number }[] };
  expect(summary.total).toBe(1);
  expect(summary.bySkill).toEqual([expect.objectContaining({ skill: '20以内的进位加法', n: 1, ok: 0 })]);
  const attempts = (await app.inject('/api/attempts')).json() as { rows: { id: string; question: string }[] };
  expect(attempts.rows).toEqual([expect.objectContaining({ id: 'old-chat-attempt', question: '8 + 5 = ___' })]);
};

it('old voice, read-followup and chat-saved attempt rows still appear in cost, trace and summary routes', { meta: { guards: ['R408.7'] } }, async () => {
  const { app, db } = await setup();
  const now = new Date();
  seedVoiceAndFollowup(db, now.getTime());
  seedOldAttempt(db, now);
  await expectUsageRows(app);
  await expectTraceAndSummary(app);
});
