import { join } from 'node:path';
import { buildServer } from './server';
import { loadConfig, providerStatus } from './config';
import { openDb } from './store/db';
import { makeProvider } from './brain/registry';
import type { BrainPick, BrainSlot } from './deps';

const config = loadConfig(process.env);
const db = openDb(join(config.dataDir, 'tutor.sqlite'));

// Until Settings (T12) exists: DeepSeek Flash for both slots, effort low for grading and off for practice.
const DEFAULT_EFFORT = { grading: 'low', practice: 'off' } as const;
const brainFor = (slot: BrainSlot): BrainPick => {
  const provider = makeProvider('deepseek', config);
  return provider ? { provider, effort: DEFAULT_EFFORT[slot] } : { missing: 'DEEPSEEK_API_KEY' };
};

const app = await buildServer({ config, db, brainFor }, { serveWeb: process.env.NODE_ENV === 'production', logger: true });
app.log.info({ providers: providerStatus(config) }, 'provider availability');
await app.listen({ port: config.port, host: '0.0.0.0' });
