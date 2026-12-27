import { createHash } from 'node:crypto';
import type { ResolvedProfile } from '@tutor/shared';
import type { Db } from '../store/db';
import type { LabColumn } from './run';

export type ScoredColumn = LabColumn & { score?: { accuracy: number } };

export type LabRunRow = {
  id: string; ts: number; fixtureId: string | null; provider: string; model: string; effort: string;
  items: unknown[] | null; accuracy: number | null; latencyMs: number; cost: number; currency: string; ok: boolean; error: string | null;
};

/** Fixture history follows learner facts and the figures setting across prompt revisions. */
export const labProfileKey = ({ profile: { grade, age, textbook } }: ResolvedProfile, figures = false): string =>
  createHash('sha256').update(JSON.stringify([grade, age, textbook, figures])).digest('hex').slice(0, 16);

const toParams = (runId: string, ts: number, fixtureId: string | null) => (c: ScoredColumn, i: number) => [
  `${runId}:${i}`, ts, fixtureId, c.provider, c.model, c.effort,
  c.ok ? JSON.stringify(c.items) : null, c.score?.accuracy ?? null, c.latencyMs, c.cost, c.currency, c.ok ? 1 : 0,
  c.ok ? null : `${c.code}: ${c.message}`,
];

export const saveLabRuns = (db: Db, run: { runId: string; ts: number; fixtureId: string | null; columns: readonly ScoredColumn[]; profileKey: string }): void => {
  const stmt = db.prepare(`INSERT INTO lab_runs (id, ts, fixture_id, provider, model, effort, items_json, accuracy,
    latency_ms, cost, currency, ok, error) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const prof = db.prepare('INSERT INTO lab_run_profiles (id, profile_key) VALUES (?,?)');
  run.columns.map(toParams(run.runId, run.ts, run.fixtureId)).forEach((p) => {
    stmt.run(...p);
    prof.run(p[0], run.profileKey);
  });
};

type Raw = Record<string, string | number | null>;
const fromRow = (r: Raw): LabRunRow => ({
  id: String(r.id), ts: Number(r.ts), fixtureId: (r.fixture_id as string | null) ?? null,
  provider: String(r.provider), model: String(r.model), effort: String(r.effort),
  items: r.items_json ? (JSON.parse(String(r.items_json)) as unknown[]) : null,
  accuracy: r.accuracy === null ? null : Number(r.accuracy),
  latencyMs: Number(r.latency_ms ?? 0), cost: Number(r.cost ?? 0), currency: String(r.currency ?? 'USD'),
  ok: Number(r.ok) === 1, error: (r.error as string | null) ?? null,
});

export const listLabRuns = (db: Db, q: { runId?: string; limit?: number } = {}): LabRunRow[] => {
  const rows = q.runId
    ? db.prepare(`SELECT * FROM lab_runs WHERE id LIKE ? ORDER BY ts DESC, id ASC`).all(`${q.runId}:%`)
    : db.prepare(`SELECT * FROM lab_runs ORDER BY ts DESC, id ASC LIMIT ?`).all(q.limit ?? 100);
  return (rows as Raw[]).map(fromRow);
};

export const listFixtureRuns = (db: Db, profileKey: string, defaultProfileKey: string): LabRunRow[] =>
  (db.prepare(`SELECT r.* FROM lab_runs r
    LEFT JOIN lab_run_profiles p ON p.id = r.id
    WHERE r.fixture_id IS NOT NULL AND COALESCE(p.profile_key, ?) = ?
    ORDER BY r.ts DESC`).all(defaultProfileKey, profileKey) as Raw[]).map(fromRow);
