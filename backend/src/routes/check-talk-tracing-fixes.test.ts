import { rmSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import type { BrainProvider } from '../brain/types';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { clearTraceText } from '../trace/repo';
import { usageSummary } from '../usage/summary';
import { fakeVoice, FAKE_USAGE } from '../voice/fake-provider';
import { grade, plan } from './check-talk-fixture';

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const teachBrain = (say: string): BrainProvider => ({
  id: 'qwen', model: 'qwen3.8-flash',
  complete: async (req) => {
    const usage = { inputTokens: 2000, cachedInputTokens: 0, outputTokens: 1000 };
    if (req.prompt.includes('计划规则：')) return { text: plan, usage, latencyMs: 10 };
    if (req.prompt.includes('从孩子的回复中原样摘录她给出的答案')) return { text: '{"said":null}', usage, latencyMs: 10 };
    if (req.prompt.includes('用一句话直接回答她的问题')) return { text: JSON.stringify({ say }), usage, latencyMs: 10 };
    return { text: grade, usage, latencyMs: 10 };
  },
});

const setup = async () => {
  const config = testConfig({ TUTOR_FOLLOWUP_ENABLED: undefined });
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const provider = teachBrain('先看看个位上的数哦。');
  const brainFor = () => ({ provider, effort: 'off' as const });
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor, voice: () => voice.provider });
  cleanups.push(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = async (url: string, payload: object) => {
    const r = await app.inject({ method: 'POST', url, payload });
    expect(r.statusCode).toBe(200);
    return r.json();
  };
  return { app, db, voice, post };
};

const openTalk = async (h: Awaited<ReturnType<typeof setup>>) => {
  const reading = await h.post('/api/grade', { image: 'test-photo', forCheck: true });
  await h.post('/api/check/confirm', { checkId: reading.checkId, edits: {} });
  await expect.poll(async () => (await h.post('/api/check/talk/start', { checkId: reading.checkId, item: 0 })).kind).toBe('turn');
  const turn = await h.post('/api/check/talk/start', { checkId: reading.checkId, item: 0 });
  return { checkId: reading.checkId as string, worksheetId: reading.worksheetId as string, session: turn.session as string, opening: String(turn.lines.at(-1)?.text ?? '') };
};

const connectMic = async (h: Awaited<ReturnType<typeof setup>>, checkId: string, session: string) => {
  const frames: unknown[] = [];
  const ws = await h.app.injectWS(`/ws/check-talk?checkId=${checkId}&item=0&session=${session}`, {
    headers: { host: 'localhost' },
  }, { onInit: s => s.on('message', (data, binary) => frames.push(binary ? data : JSON.parse(data.toString()))) });
  cleanups.push(() => { ws.terminate(); });
  await vi.waitFor(() => expect(frames).toEqual([{ type: 'ready' }]));
  return { ws, frames };
};

it('ASR (B1): excludes echoed tutor line (exact and spoken-number form) while keeping genuine child answer', async () => {
  const h = await setup();
  const { checkId, session, opening } = await openTalk(h);
  expect(opening.length).toBeGreaterThan(0);
  const { ws } = await connectMic(h, checkId, session);
  const on = h.voice.emit();
  on.transcript?.(opening, 'echo-1');
  on.transcript?.(opening.replaceAll('13', '十三').replaceAll('8', '八').replaceAll('3', '三').replaceAll('6', '六'), 'echo-2');
  on.transcript?.('不够减', 'child-1');
  on.usage?.(FAKE_USAGE);
  ws.terminate();
  await vi.waitFor(() => expect(h.voice.closed()).toBe(1));
  const row = h.db.prepare("SELECT meta FROM usage WHERE purpose = 'teach-asr' ORDER BY id DESC LIMIT 1").get() as { meta: string };
  expect(JSON.parse(row.meta).turns).toEqual([{ who: 'child', text: '不够减' }]);
});

it('SESSION (B2): counts in-session teach-speak cost under perWorksheet before and after clearTraceText', async () => {
  const h = await setup();
  const { checkId, session } = await openTalk(h);
  const before = usageSummary(h.db, { period: 'today', now: new Date(), fx: 7.1, budgetCny: 0 }).perWorksheet;
  await h.post('/api/check/talk/event', { checkId, item: 0, session, event: { type: 'child', text: '为什么不用 3 减？' } });
  const speakCost = Number((h.db.prepare("SELECT SUM(cost) AS c FROM usage WHERE purpose = 'teach-speak'").get() as { c: number }).c);
  expect(speakCost).toBeGreaterThan(0);
  const after = usageSummary(h.db, { period: 'today', now: new Date(), fx: 7.1, budgetCny: 0 }).perWorksheet;
  expect(after.worksheets).toBe(1);
  expect(after.cny).toBeCloseTo(before.cny + speakCost, 6);
  clearTraceText(h.db);
  const afterClear = usageSummary(h.db, { period: 'today', now: new Date(), fx: 7.1, budgetCny: 0 }).perWorksheet;
  expect(afterClear.worksheets).toBe(1);
  expect(afterClear.cny).toBeCloseTo(after.cny, 6);
  expect(clearTraceText(h.db)).toBe(0);
});

it('ASR (grade B1): DELETE /api/trace discards pre-clear buffered speech while keeping post-clear speech', async () => {
  const h = await setup();
  const { checkId, session } = await openTalk(h);
  const { ws } = await connectMic(h, checkId, session);
  const on = h.voice.emit();
  on.transcript?.('清除前的话', 'pre-1');
  const del = await h.app.inject({ method: 'DELETE', url: '/api/trace' });
  expect(del.statusCode).toBe(200);
  on.transcript?.('清除后的话', 'post-1');
  ws.terminate();
  await vi.waitFor(() => expect(h.voice.closed()).toBe(1));
  const metas = (h.db.prepare("SELECT meta FROM usage WHERE purpose = 'teach-asr'").all() as Array<{ meta: string | null }>)
    .filter((r) => r.meta).map((r) => JSON.parse(r.meta!));
  expect(JSON.stringify(metas)).not.toContain('清除前的话');
  expect(metas.at(-1)?.turns).toEqual([{ who: 'child', text: '清除后的话' }]);
});
