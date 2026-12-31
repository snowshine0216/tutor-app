// Helpers to suppress tutor audio/text output when a reply is no longer wanted.
import type { VoiceEvents } from './types';

export const quietOutput = (blocked: () => boolean, cancel: () => void, on: Partial<VoiceEvents>, cancelOnOutput = false): Partial<VoiceEvents> => ({
  ...on,
  audioStarted: () => (blocked() ? cancel() : on.audioStarted?.()),
  audio: (pcm) => { if (!blocked()) on.audio?.(pcm); else if (cancelOnOutput) cancel(); },
  audioDone: () => { if (!blocked()) on.audioDone?.(); },
  botText: (text, done) => { if (!blocked()) on.botText?.(text, done); else if (cancelOnOutput) cancel(); },
  toolCalls: (calls) => { if (!blocked()) on.toolCalls?.(calls); },
});
