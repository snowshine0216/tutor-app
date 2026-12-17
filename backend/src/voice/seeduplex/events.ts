// Seeduplex (Doubao realtime voice 3.0) JSON events. Source: docs/vendor/doubao-seeduplex-api.md.
export const SEEDUPLEX_URL = 'wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue';
export const SEEDUPLEX_MODEL = '1.2.6.1';
export const INPUT_RATE = 16000;
export const OUTPUT_RATE = 24000;
export const PACKET_BYTES = 640; // 20 ms of 16 kHz int16 mono

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };
export type SessionOptions = {
  instructions: string; voice: string; speed?: number; tools?: readonly ToolSpec[]; sessionId?: string;
};

const session = (o: SessionOptions) => ({
  ...(o.sessionId ? { id: o.sessionId } : {}),
  model: SEEDUPLEX_MODEL,
  instructions: o.instructions,
  audio: {
    input: { format: { type: 'pcm', rate: INPUT_RATE } },
    output: { format: { type: 'pcm_s16le', rate: OUTPUT_RATE }, voice: o.voice, speed: o.speed ?? 0 },
  },
  ...(o.tools?.length ? { tools: o.tools.map((t) => ({ type: 'function', ...t })) } : {}),
});

export const sessionCreate = (o: SessionOptions) => ({ type: 'session.create', session: session(o) });
export const sessionUpdate = (o: SessionOptions) => ({ type: 'session.update', session: session(o) });
export const audioAppend = (pcm: Buffer) => ({ type: 'input_audio_buffer.append', audio: pcm.toString('base64') });
export const sayText = (text: string) => ({ type: 'speech_text_buffer.commit', text });
// Parallel calls in one response.function_call_arguments.done are answered together (must-read §Function Calling).
export const toolResults = (results: ReadonlyArray<{ callId: string; output: unknown }>) => ({
  type: 'conversation.item.create',
  items: results.map((r) => ({ call_id: r.callId, role: 'tool', content: [{ type: 'input_text', text: JSON.stringify(r.output) }] })),
});
export const toolResult = (callId: string, output: unknown) => toolResults([{ callId, output }]);
export const sessionClose = () => ({ type: 'session.close' });
export const responseCancel = () => ({ type: 'response.cancel' });
export const mute = () => ({ type: 'input_audio_mute.commit' });
export const unmute = () => ({ type: 'input_audio_unmute.commit' });

export type ToolCall = { callId: string; name: string; args: Record<string, unknown> };
type Raw = Record<string, unknown>;

export type ServerEvent =
  | { kind: 'session'; sessionId?: string; raw: Raw }
  | { kind: 'sessionClosed'; raw: Raw }
  | { kind: 'audio'; pcm: Buffer; raw: Raw }
  | { kind: 'audioDone'; raw: Raw }
  | { kind: 'userSpeechStarted'; raw: Raw }
  | { kind: 'userText'; text: string; final: boolean; raw: Raw }
  | { kind: 'asrFailed'; raw: Raw }
  | { kind: 'botText'; text: string; raw: Raw }
  | { kind: 'botTextDone'; text: string; raw: Raw }
  | { kind: 'audioStarted'; raw: Raw }
  | { kind: 'toolCalls'; calls: ToolCall[]; raw: Raw }
  | { kind: 'responseDone'; usage: Raw | undefined; raw: Raw }
  | { kind: 'error'; message: string; raw: Raw }
  | { kind: 'other'; type: string; raw: Raw };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const safeJson = (s: string): Record<string, unknown> => {
  try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
};

const toolCalls = (raw: Raw): ToolCall[] =>
  (Array.isArray(raw.items) ? raw.items : [raw]).filter((it): it is Raw => Boolean(it) && typeof it === 'object').map((it) => ({
    callId: str(it.call_id), name: str(it.name),
    args: typeof it.arguments === 'string' ? safeJson(it.arguments) : ((it.arguments as Raw) ?? {}),
  }));

const PARSERS: Record<string, (raw: Raw) => ServerEvent> = {
  'session.created': (raw) => ({ kind: 'session', sessionId: str((raw.session as Raw)?.id) || undefined, raw }),
  'session.updated': (raw) => ({ kind: 'session', sessionId: str((raw.session as Raw)?.id) || undefined, raw }),
  'session.closed': (raw) => ({ kind: 'sessionClosed', raw }),
  'response.output_audio.delta': (raw) => ({ kind: 'audio', pcm: Buffer.from(str(raw.delta), 'base64'), raw }),
  'response.output_audio.done': (raw) => ({ kind: 'audioDone', raw }),
  'conversation.item.input_audio_transcription.started': (raw) => ({ kind: 'userSpeechStarted', raw }),
  'conversation.item.input_audio_transcription.delta': (raw) => ({ kind: 'userText', text: str(raw.delta) || str(raw.text), final: false, raw }),
  'conversation.item.input_audio_transcription.completed': (raw) => ({ kind: 'userText', text: str(raw.transcript) || str(raw.text), final: true, raw }),
  'conversation.item.input_audio_transcription.failed': (raw) => ({ kind: 'asrFailed', raw }),
  'response.output_text.delta': (raw) => ({ kind: 'botText', text: str(raw.delta) || str(raw.text), raw }),
  'response.output_text.done': (raw) => ({ kind: 'botTextDone', text: str(raw.text), raw }),
  'response.output_audio.started': (raw) => ({ kind: 'audioStarted', raw }),
  'response.function_call_arguments.done': (raw) => ({ kind: 'toolCalls', calls: toolCalls(raw), raw }),
  'response.done': (raw) => ({ kind: 'responseDone', usage: (raw.usage ?? (raw.response as Raw)?.usage) as Raw | undefined, raw }),
  error: (raw) => ({ kind: 'error', message: JSON.stringify(raw.error ?? raw), raw }),
};

export const parseServerEvent = (text: string): ServerEvent => {
  const raw = safeJson(text);
  const type = str(raw.type);
  return PARSERS[type]?.(raw) ?? { kind: 'other', type, raw };
};

// Shape recorded on 2026-12-10: response.usage.{input_token_details, output_token_details}.
// input_token_details.text_tokens / audio_tokens exclude cached tokens (cached_tokens_details).
export type VoiceUsage = {
  inputText: number; inputAudio: number; cachedText: number; cachedAudio: number; outputText: number; outputAudio: number;
};
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export const voiceUsage = (u: Raw): VoiceUsage => {
  const inp = (u.input_token_details ?? {}) as Raw;
  const cached = (inp.cached_tokens_details ?? {}) as Raw;
  const out = (u.output_token_details ?? {}) as Raw;
  return {
    inputText: num(inp.text_tokens), inputAudio: num(inp.audio_tokens),
    cachedText: num(cached.text_tokens), cachedAudio: num(cached.audio_tokens),
    outputText: num(out.text_tokens), outputAudio: num(out.audio_tokens),
  };
};
