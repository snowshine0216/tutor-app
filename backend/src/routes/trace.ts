// 调用记录: every model call with its prompt, photo, raw reply, tokens, time and cost. Local only.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import type { BrainProviderId, Effort, ImageInput } from '../brain/types';
import { callOnce } from '../brain/call';
import { recordUsage } from '../usage/ledger';
import { getTrace, listTraces, type Trace } from '../trace/repo';
import { clearImages, keepImage, readImage } from '../trace/images';
import { clearTraceAndMark, readTraceStatus, type TraceStatus } from '../tracing/state';
import { unavailable } from './grade';

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50), before: z.coerce.number().int().optional() });
const idParam = z.object({ id: z.coerce.number().int() });

// The stored request, or null when it is not a brain call, was cleared, or a photo is gone.
const replayRequest = (dataDir: string, t: Trace): { prompt: string; images: ImageInput[] } | null => {
  if (t.kind !== 'brain' || !t.prompt) return null;
  const images = t.images.map((n) => readImage(dataDir, n));
  return images.every((x): x is ImageInput => x !== null) ? { prompt: t.prompt, images } : null;
};

type TraceRouteOptions = { status?: () => TraceStatus; now?: () => number };

const statusAndClear = (app: FastifyInstance, deps: AppDeps, opts: TraceRouteOptions) => {
  const now = opts.now ?? (() => Date.now());
  const statusOf = opts.status ?? (() => readTraceStatus(deps.db, false, null));
  app.get('/api/trace/status', async () => statusOf());
  app.delete('/api/trace', async () => ({ calls: clearTraceAndMark(deps.db, now()), photos: clearImages(deps.config.dataDir) }));
};

export const traceRoutes = (app: FastifyInstance, deps: AppDeps, opts: TraceRouteOptions = {}) => {
  const dataDir = deps.config.dataDir;
  app.get('/api/trace', async (req) => ({ rows: listTraces(deps.db, listQuery.parse(req.query)) }));

  app.get('/api/trace/:id', async (req, reply) => {
    const t = getTrace(deps.db, idParam.parse(req.params).id);
    return t ?? reply.code(404).send({ code: 'not_found' });
  });

  app.get<{ Params: { name: string } }>('/api/trace/image/:name', async (req, reply) => {
    const img = readImage(dataDir, req.params.name);
    if (!img) return reply.code(404).send({ code: 'not_found' });
    return reply.type(img.mime).header('cache-control', 'private, max-age=86400').send(Buffer.from(img.base64, 'base64'));
  });

  // Costs money: the page asks the parent first. Same prompt, same photo, same provider and effort.
  app.post('/api/trace/:id/replay', async (req, reply) => {
    const t = getTrace(deps.db, idParam.parse(req.params).id);
    if (!t) return reply.code(404).send({ code: 'not_found' });
    const request = replayRequest(dataDir, t);
    if (!request) return reply.code(410).send({ code: 'gone', message: 'The prompt or photo of this call was cleared' });
    const pick = deps.pickBrain({ provider: t.provider as BrainProviderId, effort: (t.effort || 'off') as Effort });
    if ('missing' in pick) return reply.code(503).send({ code: 'provider_unavailable', missing: pick.missing });
    try {
      const d = { ...pick, record: (r: Parameters<typeof recordUsage>[1]) => recordUsage(deps.db, r), now: () => new Date(), keepImage: keepImage(dataDir) };
      const text = await callOnce(d, request, { purpose: 'replay', ref: String(t.id) }, text => text);
      return { reply: text, model: pick.provider.model };
    } catch (e) { return unavailable(reply, e); }
  });

  statusAndClear(app, deps, opts);
};
