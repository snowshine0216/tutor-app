// Shared read-aloud input and silence-timeout defaults.
export type SpeakInput = { text: string; voice: string; speed: number };
export type SpeakLimits = { firstAudioMs?: number; idleAudioMs?: number; maxTotalMs?: number };

export const DEFAULT_SPEAK_LIMITS: Required<SpeakLimits> = {
  firstAudioMs: 15_000,
  idleAudioMs: 10_000,
  maxTotalMs: 5 * 60_000,
};

// Read-aloud sessions: the model must speak the given text exactly, not chat.
export const READ_ALOUD = '你是朗读员。收到的文字请一字不差地朗读出来，语气温柔、清楚、慢一点，不要加任何别的话。';
