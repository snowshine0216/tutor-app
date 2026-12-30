import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { providerStatus } from '../config';
import { BRAIN_MODELS } from '../brain/registry';
import { EFFORTS } from '../brain/types';
import { callAndParse, newId } from '../brain/call';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { sumSpend } from '../lab/run';
import { loadSettings, saveSettings } from '../settings/repo';
import { gradeOptions } from '@tutor/shared';
import { VOICES, applyPatch } from '../settings/schema';
import { sendError } from './grade';

const pingBody = z.object({ provider: z.enum(['deepseek', 'qwen']) });
const PING_PROMPT = 'Reply with exactly this json object and nothing else: {"ok": true}';
// A ping proves the key, endpoint and model work; any non-empty reply counts.
const parsePing = (text: string) => {
  if (!text.trim()) throw new Error('empty ping reply');
  return true;
};

const ping = async (deps: ServerDeps, provider: 'deepseek' | 'qwen') => {
  const pick = deps.pickBrain({ provider, effort: 'off' });
  if ('missing' in pick) return { status: 503, body: { code: 'provider_unavailable', missing: pick.missing } };
  const rows: UsageRow[] = [];
  const record = (r: UsageRow) => { rows.push(r); recordUsage(deps.db, r); };
  await callAndParse({ ...pick, record, now: () => new Date() }, { prompt: PING_PROMPT, maxTokens: 20 }, parsePing,
    { purpose: 'ping', ref: newId() });
  const s = sumSpend(rows);
  return { status: 200, body: { ok: true, model: pick.provider.model, latencyMs: s.latencyMs, cost: s.cost, currency: s.currency } };
};

const settingsView = (deps: ServerDeps) => {
  const status = providerStatus(deps.config);
  return {
    settings: loadSettings(deps.db, deps.gradePacks), voices: VOICES, efforts: EFFORTS,
    grades: gradeOptions(deps.gradePacks),
    features: { figures: deps.figures.enabled },
    diaryMedia: { enabled: Boolean(deps.config.diaryMedia) },
    models: BRAIN_MODELS.map((m) => ({ ...m, ...status[m.id] })),
  };
};

export const settingsRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.get('/api/settings', async () => settingsView(deps));
  app.put('/api/settings', async (req, reply) => {
    const r = applyPatch(loadSettings(deps.db, deps.gradePacks), req.body ?? {}, deps.gradePacks);
    if (!r.ok) return reply.code(400).send({ code: 'invalid', fields: r.fields });
    saveSettings(deps.db, r.settings);
    return { settings: r.settings };
  });
  app.post('/api/settings/ping', async (req, reply) => {
    try {
      const { provider } = pingBody.parse(req.body);
      const r = await ping(deps, provider);
      return reply.code(r.status).send(r.body);
    } catch (e) { return sendError(reply, e); }
  });
};
