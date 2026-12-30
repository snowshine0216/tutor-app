import { KEY_VARS, type Config } from '../config';
import type { ServerDeps } from '../figures/feature';
import { seeduplexProvider } from '../voice/seeduplex/provider';
import type { VoiceProvider } from '../voice/types';

const configVoice = (config: Config) => (): VoiceProvider | { missing: string } =>
  config.keys.doubao ? seeduplexProvider({ apiKey: config.keys.doubao }) : { missing: KEY_VARS.doubao };

export const voiceOf = (deps: ServerDeps) => (deps.voice ?? configVoice(deps.config))();
