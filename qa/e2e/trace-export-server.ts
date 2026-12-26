// Private QA server process for J9 Phoenix export status: runs bootFakeServer + fake Phoenix on 127.0.0.1.
import { createInterface } from 'node:readline';
import { startFakePhoenix, type FakePhoenix } from '../../backend/src/tracing/fake-server';
import { recordUsage } from '../../backend/src/usage/ledger';
import { bootFakeServer, PLACEHOLDER_KEYS, type FakeServer } from './server';

const addBrainCall = (srv: FakeServer) => recordUsage(srv.db, {
  ts: Date.now(), kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'grade',
  inputTokens: 10, outputTokens: 5, cost: 0.001, currency: 'USD', ok: true, meta: { prompt: 'P', reply: 'R' },
});

const addVoiceCall = (srv: FakeServer) => recordUsage(srv.db, {
  ts: Date.now(), kind: 'voice', provider: 'doubao', model: 'seeduplex-1.2.6.1', purpose: 'voice',
  ref: 'j9-voice-session', ok: true, inputTokens: 12, cachedInputTokens: 0, outputTokens: 18,
  inputAudioTokens: 40, cachedAudioTokens: 0, outputAudioTokens: 60, cost: 0.02, currency: 'CNY',
  meta: { turns: [{ who: 'child', text: '八加五等于几呀？' }, { who: 'tutor', text: '先从八往后数五个吧！' }] },
});

const addAttemptCall = (srv: FakeServer, purpose: 'grade' | 'explain', latencyMs: number, attempts: Array<{ ms: number; outcome: number | 'timeout' }>) =>
  recordUsage(srv.db, {
    ts: Date.now(), kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', purpose,
    inputTokens: 100, outputTokens: 20, cost: 0.002, currency: 'CNY', latencyMs, ok: true,
    meta: { prompt: 'P', reply: '{"ok":true}', host: 'dashscope.aliyuncs.com', attempts },
  });

const handleCommand = (line: string, fx: FakePhoenix, srv: FakeServer) => {
  if (line === 'down') fx.setMode('error', 503);
  if (line === 'up') fx.setMode('normal');
  if (line === 'add') addBrainCall(srv);
  if (line === 'voice') addVoiceCall(srv);
  if (line === 'retry') addAttemptCall(srv, 'grade', 72_000, [{ ms: 60_000, outcome: 'timeout' }, { ms: 12_000, outcome: 200 }]);
  if (line === 'single') addAttemptCall(srv, 'explain', 8_000, [{ ms: 8_000, outcome: 200 }]);
};

const main = async () => {
  const fx = await startFakePhoenix({ apiKey: 'fake-px-key', project: 'tutor-dev' });
  const env = { ...PLACEHOLDER_KEYS, PHOENIX_URL: fx.url, PHOENIX_API_KEY: 'fake-px-key', PHOENIX_PROJECT: 'tutor-dev' };
  const srv = await bootFakeServer({ env, tracing: { intervalMs: 100, clearRecheckMs: 100, timeoutMs: 100 } });
  const url = await srv.app.listen({ port: 0, host: '127.0.0.1' });
  process.stdout.write(`${JSON.stringify({ url })}\n`);
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => handleCommand(line, fx, srv));
  const stop = async () => { rl.close(); await srv.close(); await fx.close(); process.exit(0); };
  process.on('SIGTERM', () => { void stop(); });
  process.on('SIGINT', () => { void stop(); });
};

void main();
