// One model call with usage logging and a single retry on unreadable replies.
import { randomUUID } from 'node:crypto';
import type { BrainProvider, CompleteRequest, Effort } from './types';
import type { UsageRow } from '../usage/ledger';
import { brainCost } from '../usage/cost';

export type BrainDeps = { provider: BrainProvider; effort: Effort; record: (r: UsageRow) => void; now: () => Date };
export type FriendlyCode = 'unreadable' | 'provider_error' | 'no_items' | 'provider_unavailable';

export class FriendlyError extends Error {
  constructor(readonly code: FriendlyCode, detail: string) { super(detail); }
}

export const newId = () => randomUUID();

type CallMeta = { purpose: string; ref: string };
const MAX_REPLY = 20_000;

const usageRow = (d: BrainDeps, meta: CallMeta, fields: Partial<UsageRow>): UsageRow => ({
  ts: d.now().getTime(), kind: 'brain', provider: d.provider.id, model: d.provider.model, effort: d.effort,
  purpose: meta.purpose, ref: meta.ref, cost: 0, currency: 'USD', ok: true, ...fields,
});

const callOnce = async (d: BrainDeps, req: Omit<CompleteRequest, 'effort'>, meta: CallMeta) => {
  try {
    const r = await d.provider.complete({ ...req, effort: d.effort });
    const { cost, currency } = brainCost(d.provider.model, r.usage, d.now());
    // Raw reply kept in the local, git-ignored DB so a wrong mark can be traced later.
    d.record(usageRow(d, meta, { ...r.usage, cost, currency, latencyMs: r.latencyMs, meta: { reply: r.text.slice(0, MAX_REPLY) } }));
    return r.text;
  } catch (e) {
    const msg = (e as Error).message;
    d.record(usageRow(d, meta, { ok: false, error: msg }));
    throw new FriendlyError('provider_error', msg);
  }
};

export const callAndParse = async <T>(
  d: BrainDeps, req: Omit<CompleteRequest, 'effort'>, parse: (text: string) => T, meta: CallMeta,
): Promise<T> => {
  const attempt = async (left: number): Promise<T> => {
    const text = await callOnce(d, req, meta);
    try { return parse(text); } catch (e) {
      if (left > 0) return attempt(left - 1);
      throw new FriendlyError('unreadable', (e as Error).message);
    }
  };
  return attempt(1);
};
