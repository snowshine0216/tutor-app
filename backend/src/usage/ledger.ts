import type { Db } from '../store/db';
import { currentCodeVersion } from '../tracing/settings';
import { toBoth } from './cost';
import type { Currency } from './prices';

export type UsageRow = {
  ts: number; kind: 'brain' | 'voice' | 'video'; provider: string; model: string; effort?: string; purpose: string;
  inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; reasoningTokens?: number;
  inputAudioTokens?: number; cachedAudioTokens?: number; outputAudioTokens?: number;
  cost: number; currency: Currency; latencyMs?: number; ok: boolean; error?: string; ref?: string; code?: string; meta?: unknown;
};

const COLUMNS = [
  ['ts', 'ts'], ['kind', 'kind'], ['provider', 'provider'], ['model', 'model'], ['effort', 'effort'], ['purpose', 'purpose'],
  ['input_tokens', 'inputTokens'], ['cached_input_tokens', 'cachedInputTokens'], ['output_tokens', 'outputTokens'],
  ['reasoning_tokens', 'reasoningTokens'], ['input_audio_tokens', 'inputAudioTokens'], ['cached_audio_tokens', 'cachedAudioTokens'],
  ['output_audio_tokens', 'outputAudioTokens'], ['cost', 'cost'], ['currency', 'currency'], ['latency_ms', 'latencyMs'],
  ['ok', 'ok'], ['error', 'error'], ['ref', 'ref'], ['code', 'code'], ['meta', 'meta'],
] as const;

const toSql = (r: UsageRow) => COLUMNS.map(([, k]) => {
  const v = r[k];
  if (k === 'ok') return v ? 1 : 0;
  if (k === 'code') return r.code ?? currentCodeVersion();
  if (k === 'meta') return v === undefined ? null : JSON.stringify(v);
  if (k.endsWith('Tokens')) return (v as number | undefined) ?? 0;
  return (v as string | number | undefined) ?? null;
});

export const recordUsage = (db: Db, r: UsageRow): void => {
  const cols = COLUMNS.map(([c]) => c);
  db.prepare(`INSERT INTO usage (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...toSql(r));
};

type Window = { since: number; fx: number };
type Sums = { calls: number; usd: number; cny: number };
type CurrencyRow = { key: string; currency: Currency; calls: number; cost: number };

const fold = (rows: CurrencyRow[], fx: number): Map<string, Sums> =>
  rows.reduce((m, r) => {
    const prev = m.get(r.key) ?? { calls: 0, usd: 0, cny: 0 };
    const both = toBoth(r.cost, r.currency, fx);
    return new Map(m).set(r.key, { calls: prev.calls + r.calls, usd: prev.usd + both.usd, cny: prev.cny + both.cny });
  }, new Map<string, Sums>());

export const WORKSHEET_KEY_SQL = "COALESCE(CASE WHEN json_valid(meta) THEN json_extract(meta, '$.worksheetId') END, ref)";
const GROUP_SQL = {
  none: "'all'",
  model: 'model',
  purpose: 'purpose',
  day: "date(ts / 1000, 'unixepoch', 'localtime')",
  ref: 'ref',
  worksheet: WORKSHEET_KEY_SQL,
} as const;
export type GroupBy = keyof typeof GROUP_SQL;

const grouped = (db: Db, by: GroupBy, w: Window, where = '') =>
  db.prepare(
    `SELECT ${GROUP_SQL[by]} AS key, currency, COUNT(*) AS calls, SUM(cost) AS cost FROM usage
     WHERE ts >= ? ${where} GROUP BY key, currency`,
  ).all(w.since) as CurrencyRow[];

export const costTotals = (db: Db, w: Window): Sums =>
  fold(grouped(db, 'none', w), w.fx).get('all') ?? { calls: 0, usd: 0, cny: 0 };

export const costsBy = (db: Db, by: GroupBy, w: Window, where = '') =>
  [...fold(grouped(db, by, w, where), w.fx)].map(([key, s]) => ({ key, ...s })).sort((a, b) => b.usd - a.usd);

const fromSql = (r: Record<string, unknown>) => ({
  ...Object.fromEntries(COLUMNS.map(([c, k]) => [k, r[c] ?? undefined])),
  ok: r.ok === 1,
  meta: typeof r.meta === 'string' ? JSON.parse(r.meta) : undefined,
}) as UsageRow & { id: number };

export const recentUsage = (db: Db, limit: number) =>
  (db.prepare('SELECT * FROM usage ORDER BY ts DESC, id DESC LIMIT ?').all(limit) as Record<string, unknown>[]).map(fromSql);
