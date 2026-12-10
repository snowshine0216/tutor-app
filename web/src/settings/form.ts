// Pure helpers for the Settings page.
import { fmtCost, fmtSec } from '../lab/view';

export const toNumber = (raw: string): number | null => {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export const speedLabel = (v: number): string => `${v}（${v === 0 ? '正常' : v < 0 ? '慢一点' : '快一点'}）`;

export type PingResult = { ok: true; model: string; latencyMs: number; cost: number; currency: 'USD' | 'CNY' };
export const pingText = (p: PingResult, fx: number): string => `✓ ${fmtSec(p.latencyMs)} · ${fmtCost(p.cost, p.currency, fx)}`;
