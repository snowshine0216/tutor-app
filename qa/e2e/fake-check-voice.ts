import { fakeVoice, FAKE_USAGE, type FakeTurn } from '../../backend/src/voice/fake-provider';
import type { VoiceEvents, VoiceProvider, VoiceSession } from '../../backend/src/voice/types';
import { hear, SEG0 } from './fake-voice-script';

const REPLIES = ['为什么不用 3 减？', '不够', '5', '从 10 里减'];
const UNSOLICITED = '这是模型自己说的话。';

const badReply = (on: Partial<VoiceEvents>) => {
  on.botText?.(UNSOLICITED, true);
  on.audioStarted?.();
  on.audio?.(Buffer.alloc(48000, 1));
  on.audioDone?.();
  on.usage?.({ ...FAKE_USAGE, inputAudio: 50 });
};

const answer = (on: Partial<VoiceEvents>, index: number) => {
  const text = REPLIES[index];
  if (!text) return;
  const id = String(index);
  on.transcript?.(text, id);
  on.speechStarted?.(); // the provider hears a sound again and repeats the same finished reply
  on.transcript?.(text, id);
  on.userText?.(text, true);
  badReply(on); // queued output still arrives after the app cancels the automatic response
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
  const longOpening = turn.text.includes('够减 8 吗') && !turn.text.includes('3 比 8 小');
  turn.audio(Buffer.alloc(longOpening ? 240_000 : 9_600));
  const finish = () => {
    if (longOpening) turn.audio(Buffer.alloc(57_600));
    turn.done();
    turn.usage();
  };
  setTimeout(finish, longOpening ? 1800 : 10);
};

export const checkVoice = (): VoiceProvider => {
  const { provider } = fakeVoice({ pace: read });
  return { ...provider, open: async (opts, on) => {
    const session = await provider.open(opts, on);
    return on.transcript ? micSession(on, session) : session;
  } };
};
