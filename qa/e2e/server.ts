// QA-owned boot of the real app on scripted providers (QD2): real routes, real calculator, real SQLite in a temp
// dataDir, seeded synthetic history. Brain replies come from qa/fixtures/replies/; voice is scripted (fake-voice-script.ts).
// backend/src/main.ts and every production path stay untouched. Run it: npm run qa:serve (port 8788).
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { testConfig } from '../../backend/src/test-config';
import { KEY_VARS } from '../../backend/src/config';
import type { Db } from '../../backend/src/store/db';
import type { TracingLoopOptions } from '../../backend/src/tracing/loop';
import { openDb } from '../../backend/src/store/db';
import { settingsBrainFor } from '../../backend/src/settings/brain';
import { loadSettings } from '../../backend/src/settings/repo';
import { scriptedVoice } from './fake-voice-script';
import type { VoiceProvider } from '../../backend/src/voice/types';
import type { SpeechProvider } from '../../backend/src/dictation/speech';
import type { BrainProvider, BrainProviderId } from '../../backend/src/brain/types';
import type { BrainChoice } from '../../backend/src/brain/defaults';
import type { BrainSlot } from '../../backend/src/deps';
import { imageSize, scriptedBrain, sha256Of, type ScriptedReply } from './fake-brain';
import { applySeed } from './seed';
import { QA_VIDEO_WORKSPACE, scriptedVideoFetch } from './fake-video';

export const FIXTURES = fileURLToPath(new URL('../fixtures', import.meta.url));

type ReplyFile = { image?: string; delayMs?: number; promptIncludes?: ScriptedReply['promptIncludes']; reply: unknown; itemOrder?: Partial<Record<BrainProviderId, number[]>> };

export const loadReplies = (dir = join(FIXTURES, 'replies'), provider: BrainProviderId = 'qwen'): ScriptedReply[] =>
  readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const r = JSON.parse(readFileSync(join(dir, f), 'utf8')) as ReplyFile;
    const order = r.itemOrder?.[provider];
    const sheet = r.reply as { items: unknown[] };
    const reply = order ? { ...sheet, items: order.map((i) => sheet.items[i]) } : r.reply;
    const text = typeof reply === 'string' ? reply : JSON.stringify(reply);
    if (!r.image) return { id: f, promptIncludes: r.promptIncludes, text, delayMs: r.delayMs };
    const base64 = readFileSync(join(FIXTURES, 'images', r.image)).toString('base64');
    return { id: f, sha256: sha256Of(base64), size: imageSize(base64), text, delayMs: r.delayMs };
  });

// Placeholder values (never real keys) so the parent pages list both models as available and can switch between
// them (J7, J8). Every provider is injected below, so nothing ever sends these anywhere.
export const PLACEHOLDER_KEYS: Readonly<Record<string, string>> =
  Object.fromEntries(Object.values(KEY_VARS).map((name) => [name, 'fake-placeholder']));

export type FakeServer = {
  app: FastifyInstance; dataDir: string; db: Db;
  brain: (slot: BrainSlot) => BrainProvider; settings: () => ReturnType<typeof loadSettings>; close: () => Promise<void>;
};

const scriptedSpeech = (): SpeechProvider => ({
  id: 'qwen', model: 'fake-qwen3-asr-flash',
  listen: async (wav) => ({ text: '今天去公圆玩', seconds: Math.max(1, Math.round(wav.length / 32_000)), audioTokens: 0, outputTokens: 0, latencyMs: 1 }),
});

export const bootFakeServer = async (o: { env?: Record<string, string | undefined>; now?: Date; tracing?: TracingLoopOptions; voice?: () => VoiceProvider; speech?: () => SpeechProvider } = {}): Promise<FakeServer> => {
  const config = testConfig({ HAPPY_WAN_WORKSPACE_ID: QA_VIDEO_WORKSPACE, ...o.env }); // a fresh temp dataDir, asserted to be scratch (R2)
  const db = openDb(join(config.dataDir, 'tutor.sqlite'));
  applySeed(db, o.now ?? new Date());
  const brainForProvider = (id: BrainProviderId) => scriptedBrain(loadReplies(undefined, id), id);
  const brains = { qwen: brainForProvider('qwen'), deepseek: brainForProvider('deepseek') };
  const pickBrain = (c: BrainChoice) => ({ provider: brains[c.provider], effort: c.effort });
  const brainFor = settingsBrainFor(db, pickBrain);
  const app = await buildServer(
    { config, db, brainFor, pickBrain, voice: o.voice ?? (() => scriptedVoice()), speech: o.speech ?? (() => scriptedSpeech()), videoFetch: scriptedVideoFetch },
    { serveWeb: true, tracing: o.tracing },
  );
  const brain = (slot: BrainSlot) => { const p = brainFor(slot); if ('missing' in p) throw new Error(p.missing); return p.provider; };
  const close = async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); };
  return { app, dataDir: config.dataDir, db, brain, settings: () => loadSettings(db), close };
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.QA_PORT ?? 8788);
  if (!existsSync(fileURLToPath(new URL('../../web/dist', import.meta.url)))) console.warn('web/dist is missing: run npm run build first to serve the app');
  const s = await bootFakeServer({ env: { ...PLACEHOLDER_KEYS, TUTOR_FOLLOWUP_ENABLED: '1' } });
  await s.app.listen({ port, host: '127.0.0.1' });
  console.log(`fake-mode tutor on http://127.0.0.1:${port} (dataDir ${s.dataDir}); Ctrl-C to stop`);
  const stop = async () => { await s.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
