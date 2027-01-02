// A private fake-mode server for the figure-history journey: run as `tsx e2e/figure-server.ts <port> <dataDir>`. Same wiring as
// server.ts (real routes, scripted brain and voice, temp SQLite, no spend) plus the scripted replies of the synthetic figure
// sheets; its own port and an empty database, so the journeys' shared instance stays clean. The journey stops and starts this
// process again on the same dataDir to prove the figures survive a backend restart (figure-world.ts does the spawning).
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildServer } from '../../backend/src/server';
import { loadConfig, LIVE_DATA_DIR } from '../../backend/src/config';
import { assertScratchDataDir } from '../../backend/src/safety';
import { openDb } from '../../backend/src/store/db';
import { settingsBrainFor } from '../../backend/src/settings/brain';
import type { BrainChoice } from '../../backend/src/brain/defaults';
import type { BrainProviderId } from '../../backend/src/brain/types';
import { imageSize, scriptedBrain, sha256Of, type ScriptedReply } from './fake-brain';
import { fakeVoice } from '../../backend/src/voice/fake-provider';
import { loadReplies, offlineWebRoot, PLACEHOLDER_KEYS } from './server';
import { png, REPLIES } from './figure-sheets';

const photoReply = ({ sheet, text }: (typeof REPLIES)[number]): ScriptedReply => {
  const base64 = png(sheet).toString('base64');
  return { id: `figure-${sheet.id}`, sha256: sha256Of(base64), size: imageSize(base64), text };
};

const [port, dataDir] = [Number(process.argv[2]), process.argv[3]];
if (!port || !dataDir) throw new Error('usage: tsx e2e/figure-server.ts <port> <dataDir>');
assertScratchDataDir(dataDir, [tmpdir()], LIVE_DATA_DIR); // never the live data folder
// FIGURES_ENABLED comes from the spawning world (figure-world.ts sets it explicitly, on or off); unset means off, as in production.
const config = { ...loadConfig({ ...PLACEHOLDER_KEYS, FIGURES_ENABLED: process.env.FIGURES_ENABLED }), dataDir };
const db = openDb(join(dataDir, 'tutor.sqlite'));
const brainOf = (id: BrainProviderId) => scriptedBrain([...REPLIES.map(photoReply), ...loadReplies(undefined, id)], id);
const brains = { qwen: brainOf('qwen'), deepseek: brainOf('deepseek') };
const pickBrain = (c: BrainChoice) => ({ provider: brains[c.provider], effort: c.effort });
const app = await buildServer({ config, db, brainFor: settingsBrainFor(db, pickBrain), pickBrain, voice: () => fakeVoice().provider }, { serveWeb: true, webRoot: offlineWebRoot(dataDir) });
await app.listen({ port, host: '127.0.0.1' });
// A browser's keep-alive connection would hold a graceful close open: drop them first so the database always closes.
const stop = async () => { app.server.closeAllConnections(); await app.close(); db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
