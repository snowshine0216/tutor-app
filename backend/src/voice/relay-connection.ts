import type { VoiceEvents, VoiceLog, VoiceOpen, VoiceProvider, VoiceSession } from './types';

export const openRelayVoice = async (
  provider: VoiceProvider, options: VoiceOpen, listeners: Partial<VoiceEvents>, log?: VoiceLog,
) => {
  let session: VoiceSession | undefined;
  session = await provider.open(options, {
    ...listeners,
    log: (event, fields) => log?.(event, { sessionId: session?.sessionId(), ...fields }),
  });
  return session;
};
