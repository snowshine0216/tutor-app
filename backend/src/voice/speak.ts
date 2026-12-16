// Read-aloud through Doubao: a short muted session speaks the given text exactly, then closes.
// Replaces the browser's speech voice for explanations, hints and praise.
import { spokenBlanks } from '@tutor/shared';
import type { VoiceProvider } from './types';
import type { VoiceUsage } from './seeduplex/events';
import { READ_ALOUD } from './persona';

export type SpeakInput = { text: string; voice: string; speed: number };
export type Spoken = { pcm: Buffer; usage: VoiceUsage[] };

const TIMEOUT_MS = 20_000;

export const speakText = async (p: VoiceProvider, input: SpeakInput, o: { timeoutMs?: number } = {}): Promise<Spoken> => {
  const chunks: Buffer[] = [];
  const usage: VoiceUsage[] = [];
  let finished: () => void = () => undefined;
  let failed: (e: Error) => void = () => undefined;
  const done = new Promise<void>((resolve, reject) => { finished = resolve; failed = reject; });
  const session = await p.open({ instructions: READ_ALOUD, voice: input.voice, speed: input.speed, muted: true }, {
    audio: (b) => chunks.push(b),
    usage: (u) => { usage.push(u); finished(); }, // response.done comes after the last audio chunk
    error: (m) => failed(new Error(m)),
  });
  const timer = setTimeout(() => failed(new Error('read-aloud timed out')), o.timeoutMs ?? TIMEOUT_MS);
  try {
    session.say(spokenBlanks(input.text));
    await done;
    return { pcm: Buffer.concat(chunks), usage };
  } finally {
    clearTimeout(timer);
    await session.close();
  }
};
