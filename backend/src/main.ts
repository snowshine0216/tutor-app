import { join } from 'node:path';
import { buildServer } from './server';
import { loadConfig, providerStatus } from './config';
import { openDb } from './store/db';
import { DEFAULT_BRAIN, pickBrain } from './brain/defaults';
import type { BrainSlot } from './deps';

const config = loadConfig(process.env);
const db = openDb(join(config.dataDir, 'tutor.sqlite'));

// Until Settings (T12) exists: the per-slot defaults.
const brainFor = (slot: BrainSlot) => pickBrain(config, DEFAULT_BRAIN[slot]);

const app = await buildServer({ config, db, brainFor, pickBrain: (c) => pickBrain(config, c) }, { serveWeb: process.env.NODE_ENV === 'production', logger: true });
app.log.info({ providers: providerStatus(config) }, 'provider availability');
await app.listen({ port: config.port, host: '0.0.0.0' });
