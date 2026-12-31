// Cost summary for the Costs page. Child spend and Lab/ping spend are kept apart (SPEC §4.4/4.5).
import type { Db } from '../store/db';
import { costTotals, costsBy, WORKSHEET_KEY_SQL } from './ledger';

export type Period = 'today' | '7d' | 'month';

export const periodStart = (period: Period, now: Date): number => {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  if (period === 'month') return new Date(y, m, 1).getTime();
  return new Date(y, m, period === '7d' ? d - 6 : d).getTime();
};

const CHILD = "AND purpose NOT IN ('lab','ping','replay')";
const LAB = "AND purpose IN ('lab','ping','replay')";
const WORKSHEET = `AND purpose IN ('grade','regrade','explain','note-pick','teach-plan','teach-speak','teach-read') AND ${WORKSHEET_KEY_SQL} IS NOT NULL`;

// Only sheets graded in the window count as worksheets (a cached re-check makes explain calls but no grade call).
const gradedSince = (since: number) => `AND ${WORKSHEET_KEY_SQL} IN (SELECT ref FROM usage WHERE purpose = 'grade' AND ts >= ${Math.trunc(since)})`;

type Query = { period: Period; now: Date; fx: number; budgetCny: number };

const perWorksheet = (rows: ReadonlyArray<{ usd: number; cny: number }>) => ({
  worksheets: rows.length,
  usd: rows.length ? rows.reduce((a, r) => a + r.usd, 0) / rows.length : 0,
  cny: rows.length ? rows.reduce((a, r) => a + r.cny, 0) / rows.length : 0,
});

const sumOf = (rows: ReadonlyArray<{ calls: number; usd: number; cny: number }>) =>
  rows.reduce((a, r) => ({ calls: a.calls + r.calls, usd: a.usd + r.usd, cny: a.cny + r.cny }), { calls: 0, usd: 0, cny: 0 });

export const usageSummary = (db: Db, q: Query) => {
  const w = { since: periodStart(q.period, q.now), fx: q.fx };
  const monthCny = costTotals(db, { since: periodStart('month', q.now), fx: q.fx }).cny;
  return {
    period: q.period, since: w.since, fx: q.fx,
    child: sumOf(costsBy(db, 'none', w, CHILD)),
    lab: sumOf(costsBy(db, 'none', w, LAB)),
    byModel: costsBy(db, 'model', w, CHILD),
    byPurpose: costsBy(db, 'purpose', w, CHILD),
    byDay: costsBy(db, 'day', w, CHILD).sort((a, b) => a.key.localeCompare(b.key)),
    perWorksheet: perWorksheet(costsBy(db, 'worksheet', w, `${WORKSHEET} ${gradedSince(w.since)}`)),
    budget: { limitCny: q.budgetCny, monthCny, over: q.budgetCny > 0 && monthCny > q.budgetCny },
  };
};
