import { expect, it, vi } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import type { BrainProvider } from '../brain/types';

const READ = '/api/read';
const GRADE = '/api/grade';
const photo = { image: 'synthetic' };
const complete = {
  [READ]: { subject: 'math', questions: [{ n: 1, sentence: '6 + 7 =', meaning: '一共有多少？', prompt: '你想试试吗？' }] },
  [GRADE]: { subject: 'math', items: [{ n: 1, question: '6 + 7 =' }] },
};

const setup = async (provider: BrainProvider | null) => {
  const db = openDb(':memory:');
  const app = await buildServer({
    config: testConfig({}), db,
    brainFor: () => provider ? { provider, effort: 'low' } : { missing: 'QWEN_API_KEY' },
    pickBrain: () => ({ missing: 'QWEN_API_KEY' }),
  });
  return { post: (url: string) => app.inject({ method: 'POST', url, payload: photo }),
    close: async () => { await app.close(); db.close(); } };
};

const gated = () => {
  const started = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  return { started: started.promise, release: gate.resolve, wait: () => { started.resolve(); return gate.promise; } };
};

const slow = async (url: string, provider: ReturnType<typeof fakeProvider>) => {
  const gate = gated();
  const app = await setup({ ...provider, complete: async (request) => { await gate.wait(); return provider.complete(request); } });
  const pending = app.post(url);
  await gate.started;
  return { ...gate, pending, close: app.close };
};

it('both slow photo routes stream leading heartbeats and a successful JSON body', { meta: { guards: ['R350.1'] } }, async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  try {
    for (const url of [READ, GRADE] as const) {
      const job = await slow(url, fakeProvider([JSON.stringify(complete[url])]));
      await vi.advanceTimersByTimeAsync(30_000);
      job.release();
      const res = await job.pending;
      await job.close();
      expect([res.statusCode, res.headers['cache-control'], res.body.slice(0, 3)]).toEqual([200, 'no-store, no-transform', '  {']);
      expect(res.json()).toHaveProperty(url === READ ? 'questions' : 'items');
    }
  } finally { vi.useRealTimers(); }
});

it('both slow photo routes encode late failures after streaming starts', { meta: { guards: ['R350.2'] } }, async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  try {
    for (const url of [READ, GRADE] as const) {
      const job = await slow(url, fakeProvider(['invalid JSON']));
      await vi.advanceTimersByTimeAsync(15_000);
      job.release();
      const res = await job.pending;
      await job.close();
      expect([res.statusCode, res.body.slice(0, 2)]).toEqual([200, ' {']);
      expect(res.json()).toMatchObject({ failedStatus: 502, code: 'bad_reply' });
    }
  } finally { vi.useRealTimers(); }
});

it('both photo routes send the timeout as 504 in the streamed envelope', { meta: { guards: ['R350.3'] } }, async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  try {
    for (const url of [READ, GRADE] as const) {
      const job = await slow(url, fakeProvider([JSON.stringify(complete[url])]));
      await vi.advanceTimersByTimeAsync(150_000);
      job.release();
      const res = await job.pending;
      await job.close();
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ failedStatus: 504, code: 'timeout' });
    }
  } finally { vi.useRealTimers(); }
});

it('both fast photo routes distinguish unreadable from bad replies and expose a missing key by name', { meta: { guards: ['R350.4'] } }, async () => {
  for (const [provider, status, code] of [[fakeProvider(['{"unreadable":true}']), 502, 'unreadable'],
    [fakeProvider(['bad']), 502, 'bad_reply'], [null, 503, 'provider_unavailable']] as const) {
    const app = await setup(provider);
    try {
      for (const url of [READ, GRADE] as const) {
        const res = await app.post(url);
        expect([res.statusCode, res.json().code]).toEqual([status, code]);
        expect(res.json().missing).toBe(provider ? undefined : 'QWEN_API_KEY');
      }
    } finally { await app.close(); }
  }
});
