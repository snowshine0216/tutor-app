// Pure conversion from a Tutor usage row to a Phoenix REST v1 LLM span (docs/SPEC-tracing.md §3).
import { createHash } from 'node:crypto';
import type { Config } from '../config';
import type { VoiceTurn } from '../voice/transcript';

type UsageMeta = { prompt?: string; reply?: string; images?: string[]; turns?: VoiceTurn[]; worksheetId?: string };

export type StoredUsageRow = {
  id: number; ts: number; kind: 'brain' | 'voice' | 'video'; provider: string; model: string;
  effort: string | null; purpose: string; inputTokens: number; cachedInputTokens: number;
  outputTokens: number; reasoningTokens: number; inputAudioTokens: number; cachedAudioTokens: number;
  outputAudioTokens: number; cost: number; currency: string; latencyMs: number | null;
  ok: boolean; error: string | null; ref: string | null; code: string | null; meta: UsageMeta;
};

export type PhoenixSpan = {
  name: string; context: { trace_id: string; span_id: string }; span_kind: 'LLM';
  start_time: string; end_time: string; status_code: 'OK' | 'ERROR'; status_message: string;
  attributes: {
    'input.value': string; 'output.value': string; 'llm.model_name': string; 'llm.provider': string;
    'llm.token_count.prompt': number; 'llm.token_count.completion': number; 'llm.token_count.total': number;
    'session.id'?: string;
    metadata: { usageId: number; effort?: string; cost: number; currency: string; code: string; photos?: string[]; turns?: VoiceTurn[]; worksheetId?: string };
  };
};

type LinkHost = Pick<Config, 'publicHost' | 'host' | 'port'>;

export const traceIds = (dbId: string, usageId: number): { traceId: string; spanId: string } => {
  const digest = createHash('sha256').update(`${dbId}:${usageId}`).digest('hex');
  return { traceId: digest.slice(0, 32), spanId: digest.slice(32, 48) };
};

const photoBaseUrl = (cfg: LinkHost): string =>
  cfg.publicHost
    ? `https://${cfg.publicHost}`
    : `http://${cfg.host === '0.0.0.0' ? '127.0.0.1' : cfg.host}:${cfg.port}`;

const tokenCounts = (r: StoredUsageRow) => {
  // Brain inputTokens already includes cached tokens (usage/cost.ts); Seeduplex voice excludes them (events.ts).
  const prompt = r.kind === 'voice'
    ? r.inputTokens + r.cachedInputTokens + r.inputAudioTokens + r.cachedAudioTokens
    : r.inputTokens;
  const completion = r.kind === 'voice' ? r.outputTokens + r.outputAudioTokens : r.outputTokens;
  return { prompt, completion, total: prompt + completion };
};

const ioOf = (r: StoredUsageRow) => {
  const turns = Array.isArray(r.meta.turns) ? r.meta.turns : undefined;
  if (r.kind === 'voice' && turns) {
    return {
      input: turns.filter((t) => t.who === 'child').map((t) => t.text).join('\n'),
      output: turns.filter((t) => t.who === 'tutor').map((t) => t.text).join('\n'),
      turns,
    };
  }
  return { input: r.meta.prompt ?? '', output: r.meta.reply ?? '', turns: undefined };
};

const photoLinksOf = (r: StoredUsageRow, host: LinkHost): string[] => {
  if (r.purpose === 'practice') return [];
  const names = Array.isArray(r.meta.images) ? r.meta.images : [];
  const base = photoBaseUrl(host);
  return names.map((name) => `${base}/api/trace/image/${encodeURIComponent(name)}`);
};

const buildMetadata = (r: StoredUsageRow, photos: string[], turns?: VoiceTurn[]) => ({
  usageId: r.id,
  ...(r.effort ? { effort: r.effort } : {}),
  cost: r.cost,
  currency: r.currency,
  code: r.code ?? 'dev',
  ...(photos.length ? { photos } : {}),
  ...(turns?.length ? { turns } : {}),
  ...(typeof r.meta.worksheetId === 'string' && r.meta.worksheetId ? { worksheetId: r.meta.worksheetId } : {}),
});

const buildAttributes = (r: StoredUsageRow, host: LinkHost): PhoenixSpan['attributes'] => {
  const tokens = tokenCounts(r);
  const io = ioOf(r);
  return {
    'input.value': io.input, 'output.value': io.output,
    'llm.model_name': r.model, 'llm.provider': r.provider,
    'llm.token_count.prompt': tokens.prompt,
    'llm.token_count.completion': tokens.completion,
    'llm.token_count.total': tokens.total,
    ...(r.ref ? { 'session.id': r.ref } : {}),
    metadata: buildMetadata(r, photoLinksOf(r, host), io.turns),
  };
};

export const rowToSpan = (r: StoredUsageRow, dbId: string, host: LinkHost): PhoenixSpan => {
  const { traceId, spanId } = traceIds(dbId, r.id);
  const startMs = r.ts - Math.max(0, r.latencyMs ?? 0);
  return {
    name: r.purpose, context: { trace_id: traceId, span_id: spanId }, span_kind: 'LLM',
    start_time: new Date(startMs).toISOString(), end_time: new Date(r.ts).toISOString(),
    status_code: r.ok ? 'OK' : 'ERROR', status_message: r.ok ? '' : (r.error ?? 'error'),
    attributes: buildAttributes(r, host),
  };
};
