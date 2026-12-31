// Utterance boundary detector shared by fake-check-voice.ts (J28) and fake-understand-voice.ts (J30).
export type Seg = { inSpeech: boolean; speechMs: number; quietMs: number };
export const SEG0: Seg = { inSpeech: false, speechMs: 0, quietMs: 0 };
const LOUD_RMS = 500; // int16; the injected mic is exact zeros between lines
const END_QUIET_MS = 700; // longer than the pauses inside a TTS sentence

const rms = (pcm: Buffer): number => {
  const n = Math.floor(pcm.length / 2);
  if (!n) return 0;
  const sum = Array.from({ length: n }, (_, i) => pcm.readInt16LE(i * 2) ** 2).reduce((a, b) => a + b, 0);
  return Math.sqrt(sum / n);
};

/** One 16 kHz int16 frame in; an utterance's length out when 700 ms of quiet ends it. */
export const hear = (s: Seg, frame: Buffer): { seg: Seg; utteranceMs?: number } => {
  const ms = frame.length / 32;
  const loud = rms(frame) > LOUD_RMS;
  if (!s.inSpeech) return { seg: loud ? { inSpeech: true, speechMs: ms, quietMs: 0 } : s };
  if (loud) return { seg: { inSpeech: true, speechMs: s.speechMs + s.quietMs + ms, quietMs: 0 } };
  const quietMs = s.quietMs + ms;
  return quietMs >= END_QUIET_MS ? { seg: SEG0, utteranceMs: s.speechMs } : { seg: { ...s, quietMs } };
};
