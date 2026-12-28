// Speech-to-text interface and Qwen3-ASR-Flash HTTP adapter (no retry; 30 s timeout).
import { QWEN_DEFAULT_BASE_URL } from '../brain/providers/qwen';

export type SpeechResult = {
  text: string;
  seconds: number;
  audioTokens: number;
  outputTokens: number;
  latencyMs: number;
};

export type SpeechProvider = {
  id: string;
  model: string;
  listen: (wav: Buffer) => Promise<SpeechResult>;
};

type QwenSpeechOptions = {
  apiKey: string;
  baseURL?: string;
  fetch?: typeof fetch;
};

const QWEN_SPEECH_MODEL = 'qwen3-asr-flash';
const SPEECH_TIMEOUT_MS = 30_000;

type AsrResponse = {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: {
    prompt_tokens?: number;
    prompt_tokens_details?: { audio_tokens?: number };
    completion_tokens?: number;
    seconds?: number;
  };
};

const nonNegNumber = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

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
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('speech_bad_reply');
  const u = data.usage;
  return {
    text: content,
    seconds: nonNegNumber(u?.seconds),
    audioTokens: nonNegNumber(u?.prompt_tokens_details?.audio_tokens ?? u?.prompt_tokens),
    outputTokens: nonNegNumber(u?.completion_tokens),
    latencyMs,
  };
};

const fetchWithTimeout = async (fetchFn: typeof fetch, url: string, apiKey: string, wav: Buffer): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('speech_timeout')), SPEECH_TIMEOUT_MS);
  try {
    return await fetchFn(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: speechBody(wav),
      signal: controller.signal,
    });
  } catch {
    throw new Error(controller.signal.aborted ? 'speech_timeout' : 'speech_network');
  } finally {
    clearTimeout(timer);
  }
};

export const qwenSpeechProvider = (opts: QwenSpeechOptions): SpeechProvider => {
  const base = (opts.baseURL ?? QWEN_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const url = `${base}/chat/completions`;
  const fetchFn = opts.fetch ?? globalThis.fetch;
  return {
    id: 'qwen',
    model: QWEN_SPEECH_MODEL,
    listen: async (wav: Buffer) => {
      const t0 = Date.now();
      const res = await fetchWithTimeout(fetchFn, url, opts.apiKey, wav);
      if (!res.ok) throw new Error(`speech_http_${res.status}`);
      let json: unknown;
      try { json = await res.json(); } catch { throw new Error('speech_bad_reply'); }
      return parseReply(json, Date.now() - t0);
    },
  };
};
