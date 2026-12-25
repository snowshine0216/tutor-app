// Shared read-aloud input and silence-timeout defaults.
export type SpeakInput = { text: string; voice: string; speed: number };
export type SpeakLimits = { firstAudioMs?: number; idleAudioMs?: number; maxTotalMs?: number };

export const DEFAULT_SPEAK_LIMITS: Required<SpeakLimits> = {
  firstAudioMs: 15_000,
  idleAudioMs: 10_000,
  maxTotalMs: 5 * 60_000,
};
