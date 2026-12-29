// Voice-to-text route (T160): POST /api/dictation. Audio is never written to disk; text is never stored or logged.
import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { newId } from '../brain/call';
import { KEY_VARS, type Config } from '../config';
import type { AppDeps } from '../deps';
import { correctHeard } from '../dictation/correct';
import { BadSpeechReply, qwenSpeechProvider, type SpeechProvider, type SpeechResult } from '../dictation/speech';
import { loadProfile } from '../settings/profile';
import { speechCost } from '../usage/cost';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { pcmFromWav, wavFromPcm } from '../voice/wav';

const bodySchema = z.object({ audio: z.string().min(1) });
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const SAMPLE_RATE = 16_000;
const BYTES_PER_SEC = SAMPLE_RATE * 2;
const MIN_BYTES = Math.round(0.3 * BYTES_PER_SEC);
const MAX_BYTES = Math.round(121 * BYTES_PER_SEC);
const SAFE_CODE_RE = /^speech_(?:timeout|network|bad_reply|cut_off|http_[1-5]\d{2})$/;

const configSpeech = (config: Config) => (): SpeechProvider | { missing: string } =>
  config.keys.qwen
    ? qwenSpeechProvider({ apiKey: config.keys.qwen, baseURL: config.dashscopeBaseUrl })
    : { missing: KEY_VARS.qwen };

const speechOf = (deps: AppDeps) => (deps.speech ?? configSpeech(deps.config))();

const decodeWav = (raw: string): Buffer | null => {
  if (raw.length % 4 !== 0 || !BASE64_RE.test(raw)) return null;
  const buf = Buffer.from(raw, 'base64');
  try {
    const info = pcmFromWav(buf);
    const validFmt = info.sampleRate === SAMPLE_RATE && info.channels === 1 && info.bitsPerSample === 16;
    const validLen = info.pcm.length >= MIN_BYTES && info.pcm.length <= MAX_BYTES;
    return validFmt && validLen ? wavFromPcm(info.pcm, SAMPLE_RATE) : null;
  } catch {
    return null;
  }
};

const safeSpeechError = (err: unknown): string => {
  const msg = err instanceof Error ? err.message : '';
  return SAFE_CODE_RE.test(msg) ? msg : 'speech_failed';
};

const speechBilling = (model: string, reply: { seconds?: number } | null) => {
  const seconds = reply?.seconds;
  const { cost, currency, unpriced } = speechCost(model, seconds);
  return { cost, currency, meta: {
    private: true,
    ...(seconds === undefined ? {} : { seconds }),
    ...(reply && unpriced ? { unpriced: true } : {}),
  } };
};

type RecordSpeechUsage = (row: UsageRow) => void;

const requestUsageRecorder = (db: AppDeps['db'], log: FastifyBaseLogger): RecordSpeechUsage => {
  let warned = false;
  return (row) => {
    try { recordUsage(db, row); }
    catch {
      if (warned) return;
      warned = true;
      log.warn('dictation_usage_write_failed');
    }
  };
};

const recordSpeechOk = (record: RecordSpeechUsage, p: SpeechProvider, ref: string, r: SpeechResult) => {
  record({
    ts: Date.now(), kind: 'voice', provider: p.id, model: p.model, purpose: 'dictation', ref, ok: true,
    ...speechBilling(p.model, r), latencyMs: r.latencyMs,
    inputAudioTokens: r.audioTokens, outputTokens: r.outputTokens,
  });
};

const recordSpeechFail = (record: RecordSpeechUsage, p: SpeechProvider, ref: string, err: unknown, latencyMs: number) => {
  const reply = err instanceof BadSpeechReply ? err : null;
  record({
    ts: Date.now(), kind: 'voice', provider: p.id, model: p.model, purpose: 'dictation', ref, ok: false,
    ...speechBilling(p.model, reply), latencyMs, error: safeSpeechError(err),
  });
};

const runSpeech = async (record: RecordSpeechUsage, p: SpeechProvider, wav: Buffer, ref: string): Promise<SpeechResult | null> => {
  const t0 = Date.now();
  try {
    const res = await p.listen(wav);
    recordSpeechOk(record, p, ref, res);
    return res;
  } catch (err) {
    recordSpeechFail(record, p, ref, err, Date.now() - t0);
    return null;
  }
};

// She has already spoken and the speech call is paid: unreadable settings must not lose her words.
const profileOf = (deps: AppDeps) => {
  try { return loadProfile(deps.db, deps.gradePacks); } catch { return undefined; }
};

const fixText = async (deps: AppDeps, heard: string, ref: string, record: RecordSpeechUsage) => {
  const pick = deps.pickBrain({ provider: 'qwen', effort: 'off' });
  if ('missing' in pick) return { text: heard, corrected: false };
  const brainDeps = {
    provider: pick.provider, effort: pick.effort,
    record,
    now: () => new Date(), privateText: true, profile: profileOf(deps),
  };
  return correctHeard(brainDeps, heard, ref);
};

const handleDictation = async (deps: AppDeps, body: unknown, reply: FastifyReply) => {
  const parsed = bodySchema.safeParse(body);
  const wav = parsed.success ? decodeWav(parsed.data.audio) : null;
  if (!wav) return reply.code(400).send({ code: 'bad_audio', message: 'Invalid 16 kHz mono 16-bit WAV audio' });
  const speech = speechOf(deps);
  if ('missing' in speech) return reply.code(503).send({ code: 'provider_unavailable', missing: speech.missing });
  const ref = newId();
  const record = requestUsageRecorder(deps.db, reply.log);
  const result = await runSpeech(record, speech, wav, ref);
  if (!result) return reply.code(502).send({ code: 'speech_failed', message: 'Speech recognition failed' });
  const heard = result.text.trim();
  if (!/[\p{L}\p{Nd}\p{Script=Han}]/u.test(heard)) return reply.code(422).send({ code: 'nothing_heard', message: 'No speech detected' });
  const outcome = await fixText(deps, heard, ref, record);
  return { heard, text: outcome.text, corrected: outcome.corrected };
};

export const dictationRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.post('/api/dictation', async (req, reply) => handleDictation(deps, req.body, reply));
};
