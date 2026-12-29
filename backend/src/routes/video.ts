import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { VIDEO_ESTIMATE_CNY } from '../video/happywan';
import { videoService, type VideoService } from '../video/service';
import { loadSettings } from '../settings/repo';
import { loadProfile } from '../settings/profile';

const body = z.object({ topic: z.string().trim().min(1).max(600) });

export const videoRoutes = (app: FastifyInstance, deps: AppDeps, fetcher?: typeof fetch, service: VideoService = videoService(deps, fetcher)) => {
  const { missing } = service;
  const enabled = () => loadSettings(deps.db).videoDemos; // read per request: the parent's toggle is hot
  app.get('/api/video/status', async () => ({ available: !missing, enabled: enabled(), ...(missing ? { missing } : {}), estimateCny: VIDEO_ESTIMATE_CNY }));
  app.post('/api/video', async (req, reply) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    if (!enabled()) return reply.code(403).send({ code: 'video_off', message: '家长还没有在设置里打开“视频小演示”。' });
    if (missing) return reply.code(503).send({ code: 'provider_unavailable', missing });
    try { return await service.start(parsed.data.topic, loadProfile(deps.db, deps.gradePacks)); }
    catch { return reply.code(502).send({ code: 'provider_error', message: '演示视频没能生成，请稍后再试。' }); }
  });
  app.get('/api/video/:taskId', async (req, reply) => {
    if (missing) return reply.code(503).send({ code: 'provider_unavailable', missing });
    try {
      const task = await service.poll((req.params as { taskId: string }).taskId);
      return task ?? reply.code(404).send({ code: 'not_found' });
    } catch { return reply.code(502).send({ code: 'provider_error', message: '暂时查不到视频，可以继续学，稍后再查看。' }); }
  });
};
