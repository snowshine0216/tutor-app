// The usage ledger as a filtered, paged list (D34): 费用 · 调用明细 and 调用记录 both read it.
import type { Db } from '../store/db';
import { summaryOf, type TraceSummary } from '../trace/repo';

export type CallFilter = { from?: string; to?: string; purpose?: string; model?: string; kind?: 'brain' | 'voice' | 'video'; ok?: boolean };
export type Paging = { page: number; size: number };
export type CallPage = { rows: TraceSummary[]; total: number } & Paging;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
// Local midnight of a YYYY-MM-DD day (the parent picks days in the Mac's time zone).
export const dayStart = (day: string): number => {
  const m = DAY.exec(day);
  if (!m) throw new Error(`bad day ${day}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
};
const nextDay = (day: string) => { const d = new Date(dayStart(day)); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };

type Clause = readonly [sql: string, value: string | number];
const clauses = (f: CallFilter): Clause[] => [
  ...(f.from ? [['ts >= ?', dayStart(f.from)] as const] : []),
  ...(f.to ? [['ts < ?', nextDay(f.to)] as const] : []),
  ...(f.purpose ? [['purpose = ?', f.purpose] as const] : []),
  ...(f.model ? [['model = ?', f.model] as const] : []),
  ...(f.kind ? [['kind = ?', f.kind] as const] : []),
  ...(f.ok === undefined ? [] : [['ok = ?', f.ok ? 1 : 0] as const]),
];

export const callsWhere = (f: CallFilter): { sql: string; params: Array<string | number> } => {
  const cs = clauses(f);
  return { sql: cs.length ? `WHERE ${cs.map(([s]) => s).join(' AND ')}` : '', params: cs.map(([, v]) => v) };
};

export const listCalls = (db: Db, f: CallFilter, p: Paging): CallPage => {
  const w = callsWhere(f);
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM usage ${w.sql}`).get(...w.params) as { n: number };
  const rows = db.prepare(`SELECT * FROM usage ${w.sql} ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...w.params, p.size, (p.page - 1) * p.size) as Record<string, unknown>[];
  return { rows: rows.map(summaryOf), total: n, ...p };
};

const distinct = (db: Db, col: 'model' | 'purpose') =>
  (db.prepare(`SELECT DISTINCT ${col} AS v FROM usage ORDER BY v`).all() as Array<{ v: string }>).map((r) => r.v);

export const callFacets = (db: Db) => ({ models: distinct(db, 'model'), purposes: distinct(db, 'purpose') });
