import type { WebSocket } from 'ws';
import { FOLLOWUP_OFF_MESSAGE } from '@tutor/shared';
import { KEY_VARS, type Config } from '../config';
import type { ServerDeps } from '../figures/feature';
import { allowsFollowup, type FollowupSession } from '../followup';
import { seeduplexProvider } from '../voice/seeduplex/provider';
import type { VoiceProvider } from '../voice/types';

const configVoice = (config: Config) => (): VoiceProvider | { missing: string } =>
  config.keys.doubao ? seeduplexProvider({ apiKey: config.keys.doubao }) : { missing: KEY_VARS.doubao };

export const voiceOf = (deps: ServerDeps) => (deps.voice ?? configVoice(deps.config))();

export const providerForSession = (deps: ServerDeps, kind: FollowupSession, socket: WebSocket) => {
  const provider = allowsFollowup(deps.config, kind) ? voiceOf(deps) : undefined;
  if (provider && !('missing' in provider)) return provider;
  const error = provider
    ? { type: 'error', code: 'provider_unavailable', missing: provider.missing }
    : { type: 'error', code: 'followup_off', message: FOLLOWUP_OFF_MESSAGE };
  socket.send(JSON.stringify(error));
  socket.close();
  return undefined;
};
