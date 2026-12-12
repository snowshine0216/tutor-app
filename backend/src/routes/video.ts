import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { createVideo, pollVideo, VIDEO_ESTIMATE_CNY, type VideoConfig, type VideoTask } from '../video/happywan';
import { topicHash, videoTasks } from '../video/tasks';
import { recordUsage } from '../usage/ledger';

const body = z.object({ topic: z.string().trim().min(1).max(600) });
const publicTask = ({ taskId, status, url, estimateCny }: VideoTask): VideoTask => ({ taskId, status, ...(url ? { url } : {}), estimateCny });
const complete = (status: string) => !['PENDING', 'RUNNING'].includes(status);

export const videoRoutes = (app: FastifyInstance, deps: AppDeps, fetcher: typeof fetch = fetch) => {
  const store = videoTasks(deps.config.dataDir);
  const inflight = new Map<string, Promise<VideoTask>>();
  const key = deps.config.keys.qwen;
  const workspace = deps.config.happywanWorkspaceId;
  const missing = !key ? 'DASHSCOPE_API_KEY' : !workspace || !/^[A-Za-z0-9-]{1,80}$/.test(workspace) ? 'HAPPY_WAN_WORKSPACE_ID' : undefined;
  const cfg: VideoConfig = { key: key ?? '', workspace: workspace ?? '' };
  const start = async (topic: string) => {
    const task = await createVideo(cfg, topic, fetcher);
    store.put({ ...task, topicHash: topicHash(topic), ts: Date.now() });
    recordUsage(deps.db, { ts: Date.now(), kind: 'video', provider: 'qwen', model: 'happywan', purpose: 'video',
      cost: VIDEO_ESTIMATE_CNY, currency: 'CNY', ok: true, ref: task.taskId, meta: { estimated: true, duration: 5, resolution: '480P' } });
    return task;
  };
  app.get('/api/video/status', async () => ({ available: !missing, ...(missing ? { missing } : {}), estimateCny: VIDEO_ESTIMATE_CNY }));
  app.post('/api/video', async (req, reply) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    if (missing) return reply.code(503).send({ code: 'provider_unavailable', missing });
    const hash = topicHash(parsed.data.topic);
    const cached = store.read().find(t => t.topicHash === hash && ['PENDING', 'RUNNING', 'SUCCEEDED'].includes(t.status));
    if (cached) return publicTask(cached);
    try {
      const pending = inflight.get(hash) ?? start(parsed.data.topic);
      inflight.set(hash, pending);
      return await pending;
    } catch { return reply.code(502).send({ code: 'provider_error', message: '演示视频没能生成，请稍后再试。' }); }
    finally { inflight.delete(hash); }
  });
  app.get('/api/video/:taskId', async (req, reply) => {
    if (missing) return reply.code(503).send({ code: 'provider_unavailable', missing });
    const id = (req.params as { taskId: string }).taskId;
    const known = store.read().find(t => t.taskId === id);
    if (!known) return reply.code(404).send({ code: 'not_found' });
    if (complete(known.status)) return publicTask(known);
    try {
      const task = await pollVideo(cfg, id, fetcher);
      store.put({ ...known, ...task });
      return task;
    } catch { return reply.code(502).send({ code: 'provider_error', message: '暂时查不到视频，可以继续学，稍后再查看。' }); }
  });
};
