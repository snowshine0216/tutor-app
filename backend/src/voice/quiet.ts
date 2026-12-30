// T128: she tapped 老师停一下 while a note was looked up. The provider starts a reply after every tool result, and the text
// "say nothing" alone does not prove silence, so that reply is cancelled and not forwarded. It ends when she speaks,
// the page asks for a line, the question changes, or a new photo opens another session (g).
import type { VoiceEvents } from './types';

type Turn = () => Readonly<{ seq: number; reason?: string }>;

export const quietOutput = (blocked: () => boolean, cancel: () => void, on: Partial<VoiceEvents>, cancelOnOutput = false): Partial<VoiceEvents> => ({
  ...on,
  audioStarted: () => (blocked() ? cancel() : on.audioStarted?.()),
  audio: (pcm) => { if (!blocked()) on.audio?.(pcm); else if (cancelOnOutput) cancel(); },
  audioDone: () => { if (!blocked()) on.audioDone?.(); },
  botText: (text, done) => { if (!blocked()) on.botText?.(text, done); else if (cancelOnOutput) cancel(); },
  toolCalls: (calls) => { if (!blocked()) on.toolCalls?.(calls); },
});

export const makeQuiet = (turn: Turn, cancel: () => void) => {
  let session: number | undefined;
  let spokeAt = -1; // the turn in which she last started to speak: a real reply to her may be on its way, so no silence then
  const quiet = (g: number) => session === g && turn().reason === 'stop';
  const end = () => { session = undefined; spokeAt = turn().seq; };
  /** The same listeners, deaf to the tutor's side while quiet. */
  const wrap = (g: number, on: Partial<VoiceEvents>) => quietOutput(() => quiet(g), cancel, {
    ...on,
    speechStarted: () => { end(); on.speechStarted?.(); },
    userText: (text, final) => { if (text.trim()) end(); on.userText?.(text, final); },
  });
  return { wrap, after: (g: number, stopped: boolean) => { if (stopped && spokeAt !== turn().seq) session = g; } };
};
