import { join } from 'node:path';
import { buildServer } from './server';
import { loadConfig, providerStatus } from './config';
import { openDb } from './store/db';

const config = loadConfig(process.env);
const db = openDb(join(config.dataDir, 'tutor.sqlite'));
const app = await buildServer({ config, db }, { serveWeb: process.env.NODE_ENV === 'production', logger: true });
app.log.info({ providers: providerStatus(config) }, 'provider availability');
await app.listen({ port: config.port, host: '0.0.0.0' });
