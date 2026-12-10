import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { saveLabRuns, listLabRuns } from './store';
import type { LabColumn } from './run';

const ok: LabColumn = { ok: true, provider: 'qwen', model: 'qwen3.8-flash', effort: 'low', subject: 'math', title: 't',
  items: [{ n: 1, question: 'q', student_answer: '1', correct_answer: '1', is_correct: true }],
  inputTokens: 10, outputTokens: 5, reasoningTokens: 0, cost: 0.001, currency: 'USD', latencyMs: 900 };
const bad: LabColumn = { ok: false, provider: 'deepseek', model: 'deepseek-flash', effort: 'off', code: 'unreadable', message: 'bad json',
  inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cost: 0, currency: 'USD', latencyMs: 0 };

describe('lab run store', () => {
  it('saves one row per column and reads them back newest first', () => {
    const db = openDb(':memory:');
    saveLabRuns(db, { runId: 'r1', ts: 1000, fixtureId: null, columns: [ok, bad] });
    const rows = listLabRuns(db, { runId: 'r1' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: 'r1:0', provider: 'qwen', effort: 'low', ok: true, latencyMs: 900, cost: 0.001, items: ok.items });
    expect(rows[1]).toMatchObject({ id: 'r1:1', ok: false, error: 'unreadable: bad json', items: null });
  });
});
