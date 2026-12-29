// Speech-to-text interface and Qwen3-ASR-Flash HTTP adapter (no retry; 30 s timeout).
import { QWEN_DEFAULT_BASE_URL } from '../brain/providers/qwen';

export type SpeechResult = {
  text: string;
  seconds?: number;
  audioTokens: number;
  outputTokens: number;
  latencyMs: number;
};

export type SpeechProvider = {
  id: string;
  model: string;
  listen: (wav: Buffer) => Promise<SpeechResult>;
};

type BadSpeechCode = 'speech_bad_reply' | 'speech_timeout' | 'speech_cut_off';

export const isCutOff = (reason: unknown): boolean => reason === 'length' || reason === 'content_filter';

export class BadSpeechReply extends Error {
  constructor(readonly seconds: number | undefined, code: BadSpeechCode = 'speech_bad_reply') { super(code); }
}

type QwenSpeechOptions = {
  apiKey: string;
  baseURL?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

const QWEN_SPEECH_MODEL = 'qwen3-asr-flash';
const SPEECH_TIMEOUT_MS = 30_000;

type AsrResponse = {
  choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown } }>;
  usage?: {
    prompt_tokens?: number;
    prompt_tokens_details?: { audio_tokens?: number };
    completion_tokens?: number;
    seconds?: number;
  };
};

const optNonNegNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;

const nonNegNumber = (v: unknown): number => optNonNegNumber(v) ?? 0;

const speechBody = (wav: Buffer): string => JSON.stringify({
  model: QWEN_SPEECH_MODEL,
  stream: false,
  asr_options: { enable_itn: false },
  messages: [{
    role: 'user',
    content: [{ type: 'input_audio', input_audio: { data: `data:audio/wav;base64,${wav.toString('base64')}` } }],
  }],
});

const parseReply = (raw: unknown, latencyMs: number): SpeechResult => {
  const data = raw as AsrResponse;
  const choice = data?.choices?.[0];
  const u = data?.usage;
  const seconds = optNonNegNumber(u?.seconds);
  if (isCutOff(choice?.finish_reason)) throw new BadSpeechReply(seconds, 'speech_cut_off');
  const content = choice?.message?.content;
  if (typeof content !== 'string') throw new BadSpeechReply(seconds);
  return {
    text: content,
    seconds,
    audioTokens: nonNegNumber(u?.prompt_tokens_details?.audio_tokens ?? u?.prompt_tokens),
    outputTokens: nonNegNumber(u?.completion_tokens),
    latencyMs,
  };
};

const requestSpeech = async (
  fetchFn: typeof fetch, url: string, apiKey: string, wav: Buffer, signal: AbortSignal,
): Promise<Response> => {
  try {
    return await fetchFn(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: speechBody(wav),
      signal,
    });
  } catch {
    if (signal.aborted) throw new BadSpeechReply(undefined, 'speech_timeout');
    throw new Error('speech_network');
  }
};

const readReplyJson = async (res: Response, signal: AbortSignal): Promise<unknown> => {
  try { return await res.json(); }
  catch { throw new BadSpeechReply(undefined, signal.aborted ? 'speech_timeout' : 'speech_bad_reply'); }
};

const fetchSpeechJson = async (
  fetchFn: typeof fetch, url: string, apiKey: string, wav: Buffer, timeoutMs: number,
): Promise<unknown> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('speech_timeout')), timeoutMs);
  try {
    const res = await requestSpeech(fetchFn, url, apiKey, wav, controller.signal);
    if (!res.ok) throw new Error(`speech_http_${res.status}`);
    return await readReplyJson(res, controller.signal);
  } finally {
    clearTimeout(timer);
  }
};

export const qwenSpeechProvider = (opts: QwenSpeechOptions): SpeechProvider => {
  const base = (opts.baseURL ?? QWEN_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const url = `${base}/chat/completions`;
  const fetchFn = opts.fetch ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? SPEECH_TIMEOUT_MS;
  return {
    id: 'qwen',
    model: QWEN_SPEECH_MODEL,
    listen: async (wav: Buffer) => {
      const t0 = Date.now();
      const json = await fetchSpeechJson(fetchFn, url, opts.apiKey, wav, timeoutMs);
      return parseReply(json, Date.now() - t0);
    },
  };
};
