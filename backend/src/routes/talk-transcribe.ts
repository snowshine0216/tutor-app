// Fast push-to-talk ASR route (T176): POST /api/talk/transcribe.
// Reuses Qwen ASR without Diary's prose rewriter; works even when TUTOR_FOLLOWUP_ENABLED is off.
import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { KEY_VARS, type Config } from '../config';
import type { AppDeps } from '../deps';
import { BadSpeechReply, qwenSpeechProvider, type SpeechProvider, type SpeechResult } from '../dictation/speech';
import { speechCost } from '../usage/cost';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { decodeWav } from '../voice/wav-decode';

const TALK_BOUNDS = { minSec: 0.3, maxSec: 60 };
const MAX_TEXT = 500;
const SAFE_CODE_RE = /^speech_(?:timeout|network|bad_reply|cut_off|http_[1-5]\d{2})$/;
const SPEECH_RE = /[\p{L}\p{Nd}\p{Script=Han}]/u;

const bodySchema = z.strictObject({
  audio: z.string().min(1),
  ref: z.string().trim().min(1).max(80).optional(),
});

const configSpeech = (config: Config) => (): SpeechProvider | { missing: string } =>
  config.keys.qwen
    ? qwenSpeechProvider({ apiKey: config.keys.qwen, baseURL: config.dashscopeBaseUrl })
    : { missing: KEY_VARS.qwen };

const speechOf = (deps: AppDeps) => (deps.speech ?? configSpeech(deps.config))();

const safeSpeechError = (err: unknown): string => {
  const msg = err instanceof Error ? err.message : '';
  return SAFE_CODE_RE.test(msg) ? msg : 'speech_failed';
};

const cleanText = (raw: string): string => {
  const trimmed = raw.trim().slice(0, MAX_TEXT);
  return SPEECH_RE.test(trimmed) ? trimmed : '';
};

const billingOf = (model: string, reply: { seconds?: number } | null, text?: string) => {
  const seconds = reply?.seconds;
  const { cost, currency, unpriced } = speechCost(model, seconds);
  const meta = {
    ...(seconds === undefined ? {} : { seconds }),
    ...(reply && unpriced ? { unpriced: true } : {}),
    ...(text ? { turns: [{ who: 'child' as const, text }] } : {}),
  };
  return { cost, currency, meta };
};

const safeRecord = (db: AppDeps['db'], log: FastifyBaseLogger, row: UsageRow) => {
  try { recordUsage(db, row); }
  catch { log.warn('talk_asr_usage_write_failed'); }
};

const recordResult = (deps: AppDeps, log: FastifyBaseLogger, p: SpeechProvider, ref: string | undefined, r: SpeechResult, text: string) => {
  safeRecord(deps.db, log, {
    ts: Date.now(), kind: 'voice', provider: p.id, model: p.model, purpose: 'talk-asr', ref, ok: true,
    ...billingOf(p.model, r, text || undefined), latencyMs: r.latencyMs,
    inputAudioTokens: r.audioTokens, outputTokens: r.outputTokens,
  });
};

const recordFailure = (deps: AppDeps, log: FastifyBaseLogger, p: SpeechProvider, ref: string | undefined, err: unknown, latencyMs: number) => {
  const reply = err instanceof BadSpeechReply ? err : null;
  safeRecord(deps.db, log, {
    ts: Date.now(), kind: 'voice', provider: p.id, model: p.model, purpose: 'talk-asr', ref, ok: false,
    ...billingOf(p.model, reply), latencyMs, error: safeSpeechError(err),
  });
};

const listen = async (deps: AppDeps, log: FastifyBaseLogger, p: SpeechProvider, wav: Buffer, ref?: string) => {
  const t0 = Date.now();
  try {
    const res = await p.listen(wav);
    const text = cleanText(res.text);
    recordResult(deps, log, p, ref, res, text);
    return { ok: true as const, text };
  } catch (err) {
    recordFailure(deps, log, p, ref, err, Date.now() - t0);
    return { ok: false as const };
  }
};

const handleTranscribe = async (deps: AppDeps, body: unknown, reply: FastifyReply) => {
  const parsed = bodySchema.safeParse(body);
  const wav = parsed.success ? decodeWav(parsed.data.audio, TALK_BOUNDS) : null;
  if (!parsed.success || !wav) return reply.code(400).send({ code: 'bad_request' });
  const speech = speechOf(deps);
  if ('missing' in speech) return reply.code(503).send({ code: 'provider_unavailable', missing: speech.missing });
  const outcome = await listen(deps, reply.log, speech, wav, parsed.data.ref);
  if (!outcome.ok) return reply.code(502).send({ code: 'speech_failed' });
  if (!outcome.text) return reply.code(422).send({ code: 'nothing_heard' });
  return { text: outcome.text };
};

export const talkTranscribeRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.post('/api/talk/transcribe', async (req, reply) => handleTranscribe(deps, req.body, reply));
};
