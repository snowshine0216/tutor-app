import { describe, it, expect } from 'vitest';
import { GRADE_1, resolveProfile } from '@tutor/shared';
import { gradePrompt } from '../brain/prompts';
import { openDb } from '../store/db';

import { labProfileKey, listFixtureRuns, saveLabRuns, listLabRuns } from './store';
import type { LabColumn } from './run';

const ok: LabColumn = { ok: true, provider: 'qwen', model: 'qwen3.8-flash', effort: 'low', subject: 'math', title: 't',
  items: [{ n: 1, question: 'q', student_answer: '1', correct_answer: '1', is_correct: true }],
  inputTokens: 10, outputTokens: 5, reasoningTokens: 0, cost: 0.001, currency: 'USD', latencyMs: 900 };
const bad: LabColumn = { ok: false, provider: 'deepseek', model: 'deepseek-flash', effort: 'off', code: 'unreadable', message: 'bad json',
  inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cost: 0, currency: 'USD', latencyMs: 0 };

const rewordedPack = { ...GRADE_1, label: { ...GRADE_1.label, en: 'First grade' } };
const anotherPack = { ...GRADE_1, id: 'g-test' };

describe('lab run store', () => {
  it('saves one row per column and reads them back newest first', () => {
    const db = openDb(':memory:');
    saveLabRuns(db, { runId: 'r1', ts: 1000, fixtureId: null, columns: [ok, bad], profileKey: labProfileKey(resolveProfile()) });
    const rows = listLabRuns(db, { runId: 'r1' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: 'r1:0', provider: 'qwen', effort: 'low', ok: true, latencyMs: 900, cost: 0.001, items: ok.items });
    expect(rows[1]).toMatchObject({ id: 'r1:1', ok: false, error: 'unreadable: bad json', items: null });
  });

  it('keys lab runs by learner facts instead of prompt wording and ignores learnerNote', { meta: { guards: ['R364.16'] } }, () => {
    const profile = resolveProfile();
    const reworded = resolveProfile({}, [rewordedPack]);
    const base = labProfileKey(profile);
    expect(gradePrompt('auto', false, reworded)).not.toBe(gradePrompt('auto', false, profile));
    expect(labProfileKey(reworded)).toBe(base);
    expect(labProfileKey(resolveProfile({ learnerNote: 'private note' }))).toBe(base);
    expect(labProfileKey(resolveProfile({ age: 8 }))).not.toBe(base);
    expect(labProfileKey(resolveProfile({ textbook: '北师大版' }))).not.toBe(base);
    expect(labProfileKey(resolveProfile({}, [anotherPack]))).not.toBe(base);
    expect(labProfileKey(profile, true)).not.toBe(base);
  });

  it('counts unstamped fixture runs as the default profile', { meta: { guards: ['R364.19'] } }, () => {
    const db = openDb(':memory:');
    const defaultKey = labProfileKey(resolveProfile(), false);
    const otherKey = labProfileKey(resolveProfile({ age: 9 }));
    db.prepare(`INSERT INTO lab_runs (id, ts, fixture_id, provider, model, effort, items_json, accuracy,
      latency_ms, cost, currency, ok, error) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run('old:0', 100, 'fx-old', 'qwen', 'qwen3.8-flash', 'low', '[]', 1, 10, 0, 'USD', 1, null);
    saveLabRuns(db, { runId: 'new', ts: 200, fixtureId: 'fx-other', columns: [ok], profileKey: otherKey });
    expect(listFixtureRuns(db, defaultKey, defaultKey).map((r) => r.fixtureId)).toEqual(['fx-old']);
    expect(listFixtureRuns(db, otherKey, defaultKey).map((r) => r.fixtureId)).toEqual(['fx-other']);
  });
});
