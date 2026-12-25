// Private QA server process for J9 Phoenix export status: runs bootFakeServer + fake Phoenix on 127.0.0.1.
import { createInterface } from 'node:readline';
import { startFakePhoenix } from '../../backend/src/tracing/fake-server';
import { recordUsage } from '../../backend/src/usage/ledger';
import { bootFakeServer, PLACEHOLDER_KEYS } from './server';

const main = async () => {
  const fx = await startFakePhoenix({ apiKey: 'fake-px-key', project: 'tutor-dev' });
  const env = { ...PLACEHOLDER_KEYS, PHOENIX_URL: fx.url, PHOENIX_API_KEY: 'fake-px-key', PHOENIX_PROJECT: 'tutor-dev' };
  const srv = await bootFakeServer({ env, tracing: { intervalMs: 100, clearRecheckMs: 100, timeoutMs: 100 } });
  const url = await srv.app.listen({ port: 0, host: '127.0.0.1' });
  process.stdout.write(`${JSON.stringify({ url })}\n`);
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (line === 'down') fx.setMode('error', 503);
    if (line === 'up') fx.setMode('normal');
    if (line === 'add') {
      recordUsage(srv.db, { ts: Date.now(), kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'grade', inputTokens: 10, outputTokens: 5, cost: 0.001, currency: 'USD', ok: true, meta: { prompt: 'P', reply: 'R' } });
    }
  });
  const stop = async () => { rl.close(); await srv.close(); await fx.close(); process.exit(0); };
  process.on('SIGTERM', () => { void stop(); });
  process.on('SIGINT', () => { void stop(); });
};

void main();
