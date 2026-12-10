import { join } from 'node:path';
import { buildServer } from './server';
import { loadConfig, providerStatus } from './config';
import { openDb } from './store/db';
import { pickBrain } from './brain/defaults';
import { settingsBrainFor } from './settings/brain';
import type { BrainChoice } from './brain/defaults';

const config = loadConfig(process.env);
const db = openDb(join(config.dataDir, 'tutor.sqlite'));

const pick = (c: BrainChoice) => pickBrain(config, c);
const brainFor = settingsBrainFor(db, pick);

const app = await buildServer({ config, db, brainFor, pickBrain: pick }, { serveWeb: process.env.NODE_ENV === 'production', logger: true });
app.log.info({ providers: providerStatus(config) }, 'provider availability');
await app.listen({ port: config.port, host: config.host });
