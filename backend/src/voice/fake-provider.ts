// Test double: an in-memory VoiceProvider. say(text) answers with audio chunks, botText and usage.
import type { VoiceEvents, VoiceOpen, VoiceProvider, VoiceSession } from './types';
import type { VoiceUsage } from './seeduplex/events';

export const FAKE_USAGE: VoiceUsage = { inputText: 100, inputAudio: 0, cachedText: 0, cachedAudio: 0, outputText: 10, outputAudio: 50 };

export const fakeVoice = (o: { fail?: string; silent?: boolean } = {}) => {
  const opened: VoiceOpen[] = []; const said: string[] = []; const raw: object[] = []; const updates: string[] = [];
  const audio: Buffer[] = []; let muted: boolean[] = []; let closed = 0; let on: Partial<VoiceEvents> = {};
  const provider: VoiceProvider = {
    id: 'doubao', model: 'seeduplex-test',
    open: async (opts, listeners) => {
      if (o.fail) throw new Error(o.fail);
      opened.push(opts); on = listeners;
      const events = listeners; // queued callbacks belong to this session, even after another open
      const timers = new Set<ReturnType<typeof setTimeout>>();
      const s: VoiceSession = {
        sendAudio: (b) => audio.push(b),
        setMuted: (m) => { muted = [...muted, m]; },
        interrupt: () => raw.push({ type: 'response.cancel' }),
        say: (text) => {
          said.push(text);
          if (o.silent) return;
          const t = setTimeout(() => {
            timers.delete(t);
            events.audioStarted?.();
            events.audio?.(Buffer.alloc(480, 1)); events.audio?.(Buffer.alloc(480, 2));
            events.botText?.(text, true); events.audioDone?.(); events.usage?.(FAKE_USAGE);
          }, 1);
          timers.add(t);
        },
        sendRaw: (ev) => raw.push(ev), updateInstructions: (instructions) => updates.push(instructions),
        sessionId: () => 'fake-session',
        close: async () => { timers.forEach(clearTimeout); timers.clear(); closed += 1; events.closed?.(); },
      };
      return s;
    },
  };
  return { provider, opened, said, raw, updates, audio, muted: () => muted, closed: () => closed, emit: () => on };
};
