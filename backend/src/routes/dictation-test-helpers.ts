import { rmSync } from 'node:fs';
import { Writable } from 'node:stream';
import { openDb } from '../store/db';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { wavFromPcm } from '../voice/wav';
import type { SpeechProvider } from '../dictation/speech';
import type { AppDeps } from '../deps';
import type { BrainProvider } from '../brain/types';

export const wavBase64 = (seconds: number, opts: { sampleRate?: number; channels?: number; bits?: number } = {}) => {
  const rate = opts.sampleRate ?? 16_000;
  const channels = opts.channels ?? 1;
  const bits = opts.bits ?? 16;
  const bytes = Math.round(seconds * rate * channels * (bits / 8));
  return wavFromPcm(Buffer.alloc(bytes), rate, channels, bits).toString('base64');
};

export const fakeHeaderWav = (claimedBytes: number, actualBytes: number) => {
  const wav = wavFromPcm(Buffer.alloc(actualBytes), 16_000, 1, 16);
  wav.writeUInt32LE(36 + claimedBytes, 4);
  wav.writeUInt32LE(claimedBytes, 40);
  return wav.toString('base64');
};

export const okBrain = (reply: string, onCall?: () => void): BrainProvider => ({
  id: 'qwen', model: 'qwen3.8-flash',
  complete: async () => {
    onCall?.();
    return { text: reply, usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 20 }, latencyMs: 12 };
  },
});

export const speechStub = (text: string, onCall?: () => void): SpeechProvider => ({
  id: 'qwen', model: 'qwen3-asr-flash',
  listen: async () => {
    onCall?.();
    return { text, seconds: 7, audioTokens: 175, outputTokens: 30, latencyMs: 700 };
  },
});

export const makeDictationApp = async (opts: {
  speech?: () => SpeechProvider | { missing: string };
  brain?: BrainProvider | { missing: string };
  pickBrain?: AppDeps['pickBrain'];
  logChunks?: string[];
  env?: Parameters<typeof testConfig>[0];
}) => {
  const config = testConfig(opts.env);
  const db = openDb(':memory:');
  const brainFor = () => (opts.brain
    ? ('missing' in opts.brain ? opts.brain : { provider: opts.brain, effort: 'off' as const })
    : { provider: okBrain('{"text":"今天去公园"}'), effort: 'off' as const });
  const logger = opts.logChunks
    ? { stream: new Writable({ write(chunk, _enc, cb) { opts.logChunks?.push(String(chunk)); cb(); } }) }
    : false;
  const app = await buildServer({ config, db, brainFor, pickBrain: opts.pickBrain ?? brainFor, speech: opts.speech }, { logger });
  const close = async () => {
    await app.close();
    db.close();
    rmSync(config.dataDir, { recursive: true });
  };
  return { app, db, dataDir: config.dataDir, close };
};
