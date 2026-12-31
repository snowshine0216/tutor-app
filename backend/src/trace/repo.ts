// The trace page reads the usage ledger: one row per model call, with the prompt/reply/photo names in meta.
import type { Db } from '../store/db';
import { sanitizeAttempts, sanitizeHost, type CallAttempt } from '../brain/providers/call-attempts';

type Meta = {
  private?: boolean;
  prompt?: string; reply?: string; images?: string[];
  turns?: Array<{ who: 'child' | 'tutor'; text: string }>;
  host?: unknown; attempts?: unknown;
};
type Raw = Record<string, unknown>;

const metaOf = (r: Raw): Meta => (typeof r.meta === 'string' ? JSON.parse(r.meta) as Meta : {});
const replayable = (r: Raw, m: Meta): boolean => r.kind === 'brain' && !m.private && Boolean(m.prompt);

export const summaryOf = (r: Raw) => {
  const m = metaOf(r);
  return {
    id: r.id as number, ts: r.ts as number, kind: r.kind as string, provider: r.provider as string, model: r.model as string,
    effort: (r.effort as string | null) ?? '', purpose: r.purpose as string, ref: (r.ref as string | null) ?? '',
    inputTokens: r.input_tokens as number, cachedInputTokens: r.cached_input_tokens as number,
    outputTokens: r.output_tokens as number, reasoningTokens: r.reasoning_tokens as number,
    inputAudioTokens: r.input_audio_tokens as number, outputAudioTokens: r.output_audio_tokens as number,
    cost: r.cost as number, currency: r.currency as string, latencyMs: (r.latency_ms as number | null) ?? 0,
    ok: r.ok === 1, error: (r.error as string | null) ?? '', hasPrompt: replayable(r, m), imageCount: m.images?.length ?? 0,
  };
};
export type TraceSummary = ReturnType<typeof summaryOf>;
export type Trace = TraceSummary & {
  prompt: string; reply: string; images: string[];
  turns?: Array<{ who: 'child' | 'tutor'; text: string }>;
  host?: string; attempts?: CallAttempt[];
};

export const listTraces = (db: Db, q: { limit: number; before?: number }): TraceSummary[] =>
  (db.prepare('SELECT * FROM usage WHERE id < ? ORDER BY id DESC LIMIT ?').all(q.before ?? Number.MAX_SAFE_INTEGER, q.limit) as Raw[])
    .map(summaryOf);

export const getTrace = (db: Db, id: number): Trace | null => {
  const r = db.prepare('SELECT * FROM usage WHERE id = ?').get(id) as Raw | undefined;
  if (!r) return null;
  const m = metaOf(r);
  const host = sanitizeHost(m.host);
  const attempts = sanitizeAttempts(m.attempts);
  return {
    ...summaryOf(r),
    prompt: m.prompt ?? '',
    reply: m.reply ?? '',
    images: m.images ?? [],
    ...(Array.isArray(m.turns) ? { turns: m.turns } : {}),
    ...(host ? { host } : {}),
    ...(attempts ? { attempts } : {}),
  };
};

const clearListeners = new WeakMap<Db, Set<() => void>>();

export const onTraceCleared = (db: Db, fn: () => void): (() => void) => {
  const set = clearListeners.get(db) ?? new Set<() => void>();
  set.add(fn);
  clearListeners.set(db, set);
  return () => { set.delete(fn); };
};

// Costs stay (the Costs page needs them, keeping only worksheetId when present); texts and photo names go.
export const clearTraceText = (db: Db): number => {
  const changes = Number(db.prepare(
    `UPDATE usage SET meta = CASE
       WHEN json_valid(meta) AND json_type(meta, '$.worksheetId') = 'text'
       THEN json_object('worksheetId', json_extract(meta, '$.worksheetId'))
       ELSE NULL
     END WHERE meta IS NOT NULL AND NOT (
       json_valid(meta) AND json_type(meta, '$.worksheetId') = 'text'
       AND meta = json_object('worksheetId', json_extract(meta, '$.worksheetId'))
     )`,
  ).run().changes);
  clearListeners.get(db)?.forEach((fn) => fn());
  return changes;
};
