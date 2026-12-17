// Privacy-safe voice incident trace recorder & fail-closed parser (F01, F4).
// Emits only allowlisted event kinds, relative timings, synthetic correlation IDs and numeric counters.
const ALLOWED_VOICE_EVENTS = [
  'open', 'turn', 'cancel', 'audioStarted', 'output', 'interrupt', 'timeout', 'close',
] as const;

type AllowedVoiceEvent = typeof ALLOWED_VOICE_EVENTS[number];
type VoiceTraceOutcome = 'ok' | 'timeout' | 'cancelled' | 'error';

type SafeVoiceEvent = Readonly<{
  tMs: number;
  kind: AllowedVoiceEvent;
  generation?: number;
}>;

export type SafeVoiceTrace = Readonly<{
  version: 1;
  correlationId: string;
  release: string;
  capability: string;
  scenario: string;
  outcome: VoiceTraceOutcome;
  expectedEffect?: 'warnTimeout' | 'cancelDeadline' | 'armDeadline';
  counters: Readonly<{ turns: number; timeouts: number; staleDropped: number }>;
  events: readonly SafeVoiceEvent[];
}>;

const EVENT_SET = new Set<string>(ALLOWED_VOICE_EVENTS);
const OUTCOME_SET = new Set<string>(['ok', 'timeout', 'cancelled', 'error']);
const EFFECT_SET = new Set<string>(['warnTimeout', 'cancelDeadline', 'armDeadline']);
const TOP_KEYS = new Set(['version', 'correlationId', 'release', 'capability', 'scenario', 'outcome', 'expectedEffect', 'counters', 'events']);
const EVENT_KEYS = new Set(['tMs', 'kind', 'generation']);
const COUNTER_KEYS = new Set(['turns', 'timeouts', 'staleDropped']);
const CORR_RE = /^vc-[a-z0-9-]{4,40}$/;

export const isVoiceTraceEnabled = (env: Record<string, string | undefined> = process.env): boolean =>
  env.TUTOR_VOICE_TRACE !== '0';

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isNonNegInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export const parseSafeVoiceTrace = (raw: unknown): SafeVoiceTrace => {
  if (!isRecord(raw)) throw new Error('voice trace must be an object');
  for (const k of Object.keys(raw)) if (!TOP_KEYS.has(k)) throw new Error(`unknown trace field: ${k}`);
  if (raw.version !== 1) throw new Error('unsupported trace version');
  if (typeof raw.correlationId !== 'string' || !CORR_RE.test(raw.correlationId)) throw new Error('invalid synthetic correlationId');
  if (typeof raw.release !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(raw.release)) throw new Error('invalid release');
  if (raw.capability !== 'voice.relay') throw new Error('invalid capability');
  if (typeof raw.scenario !== 'string' || !['silent-reply', 'cancelled-reply'].includes(raw.scenario)) throw new Error('invalid scenario');
  if (typeof raw.outcome !== 'string' || !OUTCOME_SET.has(raw.outcome)) throw new Error('invalid outcome');
  if (raw.expectedEffect !== undefined && (typeof raw.expectedEffect !== 'string' || !EFFECT_SET.has(raw.expectedEffect))) {
    throw new Error('invalid expectedEffect');
  }
  if (!isRecord(raw.counters)) throw new Error('counters must be an object');
  for (const k of Object.keys(raw.counters)) if (!COUNTER_KEYS.has(k)) throw new Error(`unknown counter: ${k}`);
  if (!isNonNegInt(raw.counters.turns) || !isNonNegInt(raw.counters.timeouts) || !isNonNegInt(raw.counters.staleDropped)) {
    throw new Error('counters must be non-negative integers');
  }
  if (!Array.isArray(raw.events) || raw.events.length === 0) throw new Error('events must be a non-empty list');
  const events: SafeVoiceEvent[] = raw.events.map((item, idx) => {
    if (!isRecord(item)) throw new Error(`event ${idx} must be an object`);
    for (const k of Object.keys(item)) if (!EVENT_KEYS.has(k)) throw new Error(`unknown event field: ${k}`);
    if (!isNonNegInt(item.tMs)) throw new Error(`event ${idx} tMs must be non-negative integer`);
    if (typeof item.kind !== 'string' || !EVENT_SET.has(item.kind)) throw new Error(`disallowed event kind: ${String(item.kind)}`);
    if (item.generation !== undefined && !isNonNegInt(item.generation)) throw new Error(`event ${idx} invalid generation`);
    return {
      tMs: item.tMs,
      kind: item.kind as AllowedVoiceEvent,
      ...(item.generation !== undefined ? { generation: item.generation } : {}),
    };
  });
  return {
    version: 1,
    correlationId: raw.correlationId,
    release: raw.release,
    capability: raw.capability,
    scenario: raw.scenario,
    outcome: raw.outcome as VoiceTraceOutcome,
    ...(raw.expectedEffect ? { expectedEffect: raw.expectedEffect as SafeVoiceTrace['expectedEffect'] } : {}),
    counters: { turns: raw.counters.turns, timeouts: raw.counters.timeouts, staleDropped: raw.counters.staleDropped },
    events,
  };
};

export const createVoiceTraceRecorder = (opts: {
  correlationId: string;
  release: string;
  capability?: string;
  scenario: string;
  nowMs?: () => number;
  enabled?: boolean;
}) => {
  const enabled = opts.enabled ?? isVoiceTraceEnabled();
  const now = opts.nowMs ?? (() => Date.now());
  const startedAt = now();
  const events: SafeVoiceEvent[] = [];
  let turns = 0;
  let timeouts = 0;
  let staleDropped = 0;

  return {
    record: (kind: string, meta?: { generation?: number; stale?: boolean; [extra: string]: unknown }) => {
      if (!enabled || !EVENT_SET.has(kind)) return;
      if (kind === 'turn') turns += 1;
      if (kind === 'timeout') timeouts += 1;
      if (meta?.stale) staleDropped += 1;
      const tMs = Math.max(0, Math.round(now() - startedAt));
      const gen = isNonNegInt(meta?.generation) ? meta.generation : undefined;
      if (events.at(-1)?.kind === kind && kind === 'output') return;
      events.push({ tMs, kind: kind as AllowedVoiceEvent, ...(gen !== undefined ? { generation: gen } : {}) });
    },
    exportTrace: (outcome: VoiceTraceOutcome, expectedEffect?: SafeVoiceTrace['expectedEffect']): SafeVoiceTrace | null => {
      if (!enabled) return null;
      return parseSafeVoiceTrace({
        version: 1,
        correlationId: opts.correlationId,
        release: opts.release,
        capability: opts.capability ?? 'voice.relay',
        scenario: opts.scenario,
        outcome,
        ...(expectedEffect ? { expectedEffect } : {}),
        counters: { turns, timeouts, staleDropped },
        events,
      });
    },
  };
};
