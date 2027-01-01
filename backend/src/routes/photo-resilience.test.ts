import { expect, it, vi } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { listTraces } from '../trace/repo';
import { usageSummary } from '../usage/summary';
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
  return { db, post: (url: string) => app.inject({ method: 'POST', url, payload: photo }),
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

const denseRead = () => {
  const labels = Array.from({ length: 15 }, (_, i) => String(i + 1));
  const patches = [
    { prompt: '一共有多少？（先凑十）' },
    { meaning: null, keywords: [{ word: null }], prompt: '直接算。' },
    { kind: 'choose', options: [12, 13, 14] },
    { kind: 'match', options: Array.from({ length: 31 }, (_, i) => `Option ${i}`) },
    { kind: 'fill', sentence: `${'a'.repeat(60)} one two three four`, meaning: '意思'.repeat(210), keywords: [
      { word: 'a'.repeat(65), meaning: 'b'.repeat(110) }, { word: 'one', meaning: '一' }, { word: 'two', meaning: '二' },
      { word: 'three', meaning: '三' }, { word: 'four', meaning: '四' }, { word: 'missing', meaning: '无' },
    ] },
    { sentence: '' }, { sentence: '字'.repeat(401) }, { options: ['字'.repeat(181)] },
    { kind: 'match', options: [] }, { kind: 'many', prompt: null },
  ];
  const questions = labels.map((label, i) => ({ label, sentence: '6 + 7 =', meaning: '算一算', prompt: '一共有多少？', ...patches[i] }));
  const point = { text: '知识'.repeat(800), explain: '讲解'.repeat(300) };
  return { subject: 'math', visibleLabels: labels, questions, points: [null, ...Array(9).fill(point)] };
};

it('G1: reads a mixed fifteen-question worksheet with one model call', { meta: { guards: ['R354.1', 'R355.3'] } }, async () => {
  const provider = fakeProvider([JSON.stringify(denseRead())]);
  const app = await setup(provider);
  try {
    const response = await app.post(READ);
    const { questions, skipped, points } = response.json();
    expect(response.statusCode).toBe(200);
    expect(questions).toHaveLength(11);
    expect(skipped).toEqual(['6', '7', '8', '9']);
    expect(questions[0].prompt).toBe('一共有多少？');
    expect(questions[2].options).toEqual(['12', '13', '14']);
    expect(questions[3].options).toHaveLength(30);
    expect(questions[4].keywords).toEqual([
      { word: 'a'.repeat(60), meaning: 'b'.repeat(100) }, { word: 'one', meaning: '一' }, { word: 'two', meaning: '二' }, { word: 'three', meaning: '三' }, { word: 'four', meaning: '四' },
    ]);
    expect(points.map((box: { explain: string }) => box.explain.length)).toEqual(Array(8).fill(500));
    expect(provider.calls).toHaveLength(1);
  } finally { await app.close(); }
});

it('G3: every position of a dense grade can be damaged without losing the other items', { meta: { guards: ['R354.3'] } }, async () => {
  const intact = Array.from({ length: 30 }, (_, i) => ({ n: i + 1, question: `${i + 1} + 1 =` }));
  const provider = fakeProvider(intact.map((_, slot) => JSON.stringify({
    subject: 'math', items: intact.map((item, i) => i === slot ? (i % 2 ? null : false) : item),
  })));
  const app = await setup(provider);
  try {
    for (let i = 0; i < intact.length; i++) {
      const res = await app.post(GRADE);
      expect(res.statusCode).toBe(200);
      expect(res.json().items.map((it: { n: number }) => it.n)).toEqual(intact.filter((_, j) => i !== j).map(it => it.n));
      expect(res.json().skipped).toEqual([`第${i + 1}题`]);
    }
    expect(provider.calls).toHaveLength(30);
  } finally { await app.close(); }
});

it('G5: both photo routes time out a hanging provider that ignores abort', { meta: { guards: ['R354.5'] } }, async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  const provider = fakeProvider([]);
  try {
    for (const url of [READ, GRADE]) {
      const job = await slow(url, provider);
      const received: number[] = [];
      void job.pending.then(res => received.push(res.json().failedStatus));
      try {
        await vi.advanceTimersByTimeAsync(149_999);
        expect(received).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(received).toEqual([504]);
        const res = await job.pending;
        expect([res.statusCode, res.json().failedStatus, res.json().code]).toEqual([200, 504, 'timeout']);
      } finally { job.release(); await job.close(); }
    }
  } finally { vi.useRealTimers(); }
});


it('a failed photo reply still pays into the Costs page and monthly budget and appears failed in traces', { meta: { guards: ['R355.9'] } }, async () => {
  const provider = fakeProvider(['private worksheet contents', JSON.stringify(complete[GRADE])]);
  const app = await setup(provider);
  try {
    expect((await app.post(GRADE)).statusCode).toBe(200);
    const rows = listTraces(app.db, { limit: 5 });
    expect(rows.map(r => [r.ok, r.error, r.inputTokens])).toEqual([[true, '', 1000], [false, 'invalid_reply', 1000]]);
    const spend = rows.reduce((total, row) => total + row.cost, 0);
    const summary = usageSummary(app.db, { period: 'month', now: new Date(), fx: 7, budgetCny: rows[0].cost * 7 });
    expect(summary.child).toMatchObject({ calls: 2, usd: spend });
    expect(summary.budget.monthCny).toBeCloseTo(spend * 7);
    expect(summary.budget.over).toBe(true);
  } finally { await app.close(); }
});
