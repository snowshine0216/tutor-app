import { fakeVoice, FAKE_USAGE, type FakeTurn } from '../../backend/src/voice/fake-provider';
import type { VoiceEvents, VoiceProvider, VoiceSession } from '../../backend/src/voice/types';
import { hear, SEG0 } from './fake-voice-script';

const REPLIES = ['你好', 'fly 什么意思', 'left 什么意思', '这整句话是什么意思'];

const answer = (on: Partial<VoiceEvents>, index: number) => {
  const text = REPLIES[index];
  if (!text) return;
  const id = String(index);
  on.transcript?.(text, id);
  on.speechStarted?.();
  on.transcript?.(text, id);
  on.userText?.(text, true);
  on.botText?.('这是模型自己说的话。', true);
  on.audioStarted?.();
  on.audio?.(Buffer.alloc(48000, 1));
  on.audioDone?.();
  on.usage?.({ ...FAKE_USAGE, inputAudio: 50 });
};

const micSession = (on: Partial<VoiceEvents>, session: VoiceSession): VoiceSession => {
  let segment = SEG0;
  let index = 0;
  return { ...session, sendAudio: frame => {
    const result = hear(segment, frame);
    if (!segment.inSpeech && result.seg.inSpeech) {
      on.speechStarted?.();
      on.userText?.('这只是临时识别', false);
    }
    segment = result.seg;
    if (result.utteranceMs !== undefined) answer(on, index++);
  } };
};

const read = (turn: FakeTurn) => {
  turn.started();
  turn.audio(Buffer.alloc(9_600));
  setTimeout(() => { turn.done(); turn.usage(); }, 10);
};

export const understandVoice = (): VoiceProvider => {
  const { provider } = fakeVoice({ pace: read });
  return { ...provider, open: async (opts, on) => {
    const session = await provider.open(opts, on);
    return on.transcript ? micSession(on, session) : session;
  } };
};
