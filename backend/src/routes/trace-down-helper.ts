// In-memory hanging-then-recovering Phoenix fetcher helper for DOWN route tests.
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { recordUsage } from '../usage/ledger';
import type { AppDeps } from '../deps';

type StoredSpan = { name: string; context: { span_id: string } };
type HangState = { hanging: boolean; inFlight: number; stored: StoredSpan[]; waiters: Array<() => void> };

export const waitFor = async (cond: () => boolean | Promise<boolean>, limitMs = 3_000): Promise<void> => {
  const until = Date.now() + limitMs;
  while (Date.now() < until) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 2));
  }
  throw new Error('condition not met in time');
};

const hangOnce = async (state: HangState, signal?: AbortSignal | null): Promise<Response> => {
  state.inFlight += 1;
  await new Promise<void>((resolve, reject) => {
    state.waiters = [...state.waiters, resolve];
    signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }).finally(() => { state.inFlight -= 1; });
  return new Response(JSON.stringify({ detail: 'unavailable' }), { status: 503 });
};

const storeUnique = (state: HangState, body: string) => {
  const data = (JSON.parse(body) as { data: StoredSpan[] }).data;
  const fresh = data.filter((s) => !state.stored.some((x) => x.context.span_id === s.context.span_id));
  state.stored = [...state.stored, ...fresh];
};

const hangFetch = (state: HangState): typeof fetch => async (url, init) => {
  if (state.hanging) return hangOnce(state, init?.signal);
  if (init?.method === 'POST') {
    storeUnique(state, String(init.body));
    return new Response(JSON.stringify({ status: 'queued' }), { status: 202 });
  }
  const ids = new URL(String(url)).searchParams.getAll('span_id');
  return new Response(JSON.stringify({ data: state.stored.filter((s) => ids.includes(s.context.span_id)) }), { status: 200 });
};

const releaseWaiters = (state: HangState) => {
  const waiting = state.waiters;
  state.hanging = false;
  state.waiters = [];
  waiting.forEach((fn) => fn());
};

export const downHarness = async (graded: string, voice?: AppDeps['voice']) => {
  const db = openDb(':memory:');
  const provider = fakeProvider([graded]);
  const state: HangState = { hanging: true, inFlight: 0, stored: [], waiters: [] };
  const config = testConfig({ TUTOR_FOLLOWUP_ENABLED: '1', PHOENIX_URL: 'http://127.0.0.1:6006', PHOENIX_API_KEY: 'fake-px-key', PHOENIX_PROJECT: 'tutor-dev' });
  const app = await buildServer({ config, db, brainFor: () => ({ provider, effort: 'low' }), pickBrain: (c) => ({ provider, effort: c.effort }), voice }, {
    tracing: { fetcher: hangFetch(state), timeoutMs: 2_000, intervalMs: 10 },
  });
  await app.ready();
  const triggerHang = async () => {
    recordUsage(db, { ts: Date.now(), kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'seed', cost: 0, currency: 'USD', ok: true });
    await waitFor(() => state.inFlight > 0);
  };
  return { app, triggerHang, recover: () => releaseWaiters(state), inFlight: () => state.inFlight, stored: () => state.stored };
};
