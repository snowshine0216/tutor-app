// One HappyWan service per server: configuration, de-duplicated task starts and polling. Shared by the /api/video
// routes and the voice tool make_video. Whether the parent allows video (视频小演示) is decided by the callers.
import type { ResolvedProfile } from '@tutor/shared';
import type { AppDeps } from '../deps';
import { createVideo, pollVideo, VIDEO_ESTIMATE_CNY, videoPrompt, type VideoConfig, type VideoTask } from './happywan';
import { topicHash, videoTasks } from './tasks';
import { recordUsage } from '../usage/ledger';

export type VideoService = {
  missing?: string;
  start: (topic: string, profile: ResolvedProfile) => Promise<VideoTask>;
  poll: (taskId: string) => Promise<VideoTask | null>; // null: not a task of this backend
};

const publicTask = ({ taskId, status, url, estimateCny }: VideoTask): VideoTask => ({ taskId, status, ...(url ? { url } : {}), estimateCny });
const complete = (status: string) => !['PENDING', 'RUNNING'].includes(status);

const missingOf = (key: string | undefined, workspace: string | undefined) =>
  !key ? 'DASHSCOPE_API_KEY' : !workspace || !/^[A-Za-z0-9-]{1,80}$/.test(workspace) ? 'HAPPY_WAN_WORKSPACE_ID' : undefined;

const recordVideo = (deps: AppDeps, taskId: string, topic: string, profile: ResolvedProfile) =>
  recordUsage(deps.db, {
    ts: Date.now(), kind: 'video', provider: 'qwen', model: 'happywan', purpose: 'video',
    cost: VIDEO_ESTIMATE_CNY, currency: 'CNY', ok: true, ref: taskId,
    meta: { estimated: true, duration: 5, resolution: '480P', prompt: videoPrompt(topic, profile).slice(0, 20_000) },
  });

export const videoService = (deps: AppDeps, fetcher: typeof fetch = deps.videoFetch ?? fetch): VideoService => {
  const store = videoTasks(deps.config.dataDir);
  const inflight = new Map<string, Promise<VideoTask>>();
  const missing = missingOf(deps.config.keys.qwen, deps.config.happywanWorkspaceId);
  const cfg: VideoConfig = { key: deps.config.keys.qwen ?? '', workspace: deps.config.happywanWorkspaceId ?? '' };
  const create = async (topic: string, profile: ResolvedProfile, hash = topicHash(videoPrompt(topic, profile))) => {
    const task = await createVideo(cfg, topic, fetcher, profile);
    store.put({ ...task, topicHash: hash, ts: Date.now() });
    recordVideo(deps, task.taskId, topic, profile);
    return task;
  };
  const start = async (topic: string, profile: ResolvedProfile) => {
    const hash = topicHash(videoPrompt(topic, profile));
    const cached = store.read().find((t) => t.topicHash === hash && ['PENDING', 'RUNNING', 'SUCCEEDED'].includes(t.status));
    if (cached) return publicTask(cached);
    const pending = inflight.get(hash) ?? create(topic, profile, hash);
    inflight.set(hash, pending);
    try { return await pending; } finally { inflight.delete(hash); }
  };
  const poll = async (taskId: string) => {
    const known = store.read().find((t) => t.taskId === taskId);
    if (!known) return null;
    if (complete(known.status)) return publicTask(known);
    const task = await pollVideo(cfg, taskId, fetcher);
    store.put({ ...known, ...task });
    return task;
  };
  return { ...(missing ? { missing } : {}), start, poll };
};
