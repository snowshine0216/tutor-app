// One model call with usage logging and a single retry on unreadable replies.
import { randomUUID } from 'node:crypto';
import type { BrainProvider, CompleteRequest, Effort, ImageInput } from './types';
import type { PhotoDiagnostic } from './photo-call';
import type { UsageRow } from '../usage/ledger';
import { brainCost, priceCurrency } from '../usage/cost';

export type BrainDeps = {
  provider: BrainProvider; effort: Effort; record: (r: UsageRow) => void; now: () => Date;
  keepImage?: (img: ImageInput) => string; // saves the photo for the trace page, returns its file name
  diagnostic?: (fields: PhotoDiagnostic) => void; // metadata only, supplied by the photo routes
  figures?: boolean; // FIGURES_ENABLED (T108): ask for, parse and stamp figure data; off (the default) is the original behaviour
};
export type FriendlyCode = 'unreadable' | 'provider_error' | 'no_items' | 'provider_unavailable' | 'timeout' | 'bad_reply';

export class FriendlyError extends Error {
  constructor(readonly code: FriendlyCode, detail: string) { super(detail); }
}

export const newId = () => randomUUID();

export type CallMeta = { purpose: string; ref: string };
const MAX_TEXT = 20_000;

// Everything the trace page shows, kept in the local, git-ignored DB: the prompt, the photo names, the raw reply.
const traceOf = (d: BrainDeps, req: Omit<CompleteRequest, 'effort'>) => ({
  prompt: req.prompt.slice(0, MAX_TEXT),
  images: d.keepImage ? (req.images ?? []).map(d.keepImage) : [],
});

const usageRow = (d: BrainDeps, meta: CallMeta, fields: Partial<UsageRow>): UsageRow => ({
  ts: d.now().getTime(), kind: 'brain', provider: d.provider.id, model: d.provider.model, effort: d.effort,
  purpose: meta.purpose, ref: meta.ref, cost: 0, currency: priceCurrency(d.provider.model), ok: true, ...fields,
});

export const callCompletion = async (d: BrainDeps, req: Omit<CompleteRequest, 'effort'>, meta: CallMeta) => {
  const trace = traceOf(d, req);
  try {
    const r = await d.provider.complete({ ...req, effort: d.effort });
    const { cost, currency } = brainCost(d.provider.model, r.usage, d.now());
    d.record(usageRow(d, meta, { ...r.usage, cost, currency, latencyMs: r.latencyMs, meta: { ...trace, reply: r.text.slice(0, MAX_TEXT) } }));
    return r;
  } catch (e) {
    const msg = (e as Error).message;
    d.record(usageRow(d, meta, { ok: false, error: msg, meta: trace }));
    throw new FriendlyError('provider_error', msg);
  }
};

export const callOnce = async (d: BrainDeps, req: Omit<CompleteRequest, 'effort'>, meta: CallMeta) =>
  (await callCompletion(d, req, meta)).text;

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
