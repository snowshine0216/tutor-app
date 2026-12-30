// Hook managing lazy day media loading, bounded-concurrency uploads (2), cancel, and deletion.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DIARY_MEDIA_MAX_BATCH_DELETE, checkDiaryMediaBatch,
  type DiaryMediaItem, type DiaryMediaKind, type DiaryMediaLimits,
} from '@tutor/shared';
import {
  commitMedia, deleteMediaBatch, deleteMediaOne, fetchDayMedia, mediaErrorMessage, presignMedia, uploadToPresignedUrl,
} from './media-api';
import { preparePhoto, prepareVideo } from './media-prepare';

export type UploadTask = { id: string; name: string; kind: DiaryMediaKind; progress: number; status: 'uploading' | 'error'; error?: string };
type ActiveUpload = { controller: AbortController; serverId?: string; day: string };
const CONCURRENCY = 2;

const chunk = <T,>(arr: readonly T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const runPool = async <T,>(list: readonly T[], limit: number, fn: (item: T) => Promise<void>) => {
  let idx = 0;
  const worker = async () => { while (idx < list.length) await fn(list[idx++]); };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
};

const uploadPrepared = async (
  targetDay: string, kind: DiaryMediaKind, file: File, limits: DiaryMediaLimits,
  active: ActiveUpload, onProgress: (pct: number) => void,
): Promise<DiaryMediaItem> => {
  const prepared = kind === 'photo' ? await preparePhoto(file) : await prepareVideo(file, limits);
  const pre = await presignMedia(targetDay, {
    kind, mime: prepared.mime, bytes: prepared.blob.size,
    ...(prepared.durationSec !== undefined ? { durationSec: prepared.durationSec } : {}),
    ...(prepared.thumbBlob ? { thumbBytes: prepared.thumbBlob.size } : {}),
  });
  active.serverId = pre.id;
  await uploadToPresignedUrl(pre.uploadUrl, pre.uploadHeaders, prepared.blob, { signal: active.controller.signal, onProgress });
  if (prepared.thumbBlob && pre.thumbUploadUrl && pre.thumbUploadHeaders) {
    await uploadToPresignedUrl(pre.thumbUploadUrl, pre.thumbUploadHeaders, prepared.thumbBlob, { signal: active.controller.signal });
  }
  return (await commitMedia(targetDay, pre.id)).item;
};

const deleteChunks = async (day: string, ids: readonly string[]): Promise<Set<string>> => {
  const removed = new Set<string>();
  for (const batch of chunk(ids, DIARY_MEDIA_MAX_BATCH_DELETE)) {
    const res = batch.length === 1 ? await deleteMediaOne(day, batch[0]) : await deleteMediaBatch(day, batch);
    res.deleted.forEach((id) => removed.add(id));
  }
  return removed;
};

type DayState = { limits: DiaryMediaLimits | null; items: DiaryMediaItem[]; error: string | null };

const useDayMediaLoader = (day: string, enabled: boolean) => {
  const [state, setState] = useState<DayState>({ limits: null, items: [], error: null });
  useEffect(() => {
    if (!enabled) { setState({ limits: null, items: [], error: null }); return; }
    const ac = new AbortController();
    fetchDayMedia(day, ac.signal)
      .then((res) => { if (!ac.signal.aborted) setState({ limits: res.limits, items: res.items, error: null }); })
      .catch(() => { if (!ac.signal.aborted) setState({ limits: null, items: [], error: '照片和视频没有加载出来' }); });
    return () => ac.abort();
  }, [day, enabled]);
  return [state, setState] as const;
};

const newJob = (file: File, i: number) => ({ file, id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}` });
const makeTask = (job: { file: File; id: string }, kind: DiaryMediaKind): UploadTask =>
  ({ id: job.id, name: job.file.name, kind, progress: 0, status: 'uploading' });

type RunCtx = {
  day: string; kind: DiaryMediaKind; limits: DiaryMediaLimits;
  activeMap: Map<string, ActiveUpload>; dayRef: { current: string };
  setUploads: React.Dispatch<React.SetStateAction<UploadTask[]>>;
  setState: React.Dispatch<React.SetStateAction<DayState>>;
};

const executeUploadJob = async (ctx: RunCtx, job: { file: File; id: string }) => {
  const active = ctx.activeMap.get(job.id);
  if (!active) return;
  const onProgress = (progress: number) => ctx.setUploads((p) => p.map((u) => (u.id === job.id ? { ...u, progress } : u)));
  try {
    const item = await uploadPrepared(ctx.day, ctx.kind, job.file, ctx.limits, active, onProgress);
    if (ctx.dayRef.current === ctx.day) ctx.setState((s) => ({ ...s, items: [...s.items, item] }));
  } catch (err) {
    if (active.serverId) void deleteMediaOne(ctx.day, active.serverId).catch(() => undefined);
    if (!(err instanceof DOMException && err.name === 'AbortError')) ctx.setState((s) => ({ ...s, error: mediaErrorMessage(err) }));
  } finally {
    ctx.activeMap.delete(job.id);
    ctx.setUploads((p) => p.filter((u) => u.id !== job.id));
  }
};

const startAddFiles = async (
  day: string, kind: DiaryMediaKind, files: File[], state: DayState, uploads: UploadTask[],
  activeMap: Map<string, ActiveUpload>, dayRef: { current: string },
  setUploads: React.Dispatch<React.SetStateAction<UploadTask[]>>,
  setState: React.Dispatch<React.SetStateAction<DayState>>,
) => {
  if (!state.limits || files.length === 0) return;
  const existing = state.items.filter((i) => i.kind === kind).length + uploads.filter((u) => u.kind === kind).length;
  const check = checkDiaryMediaBatch({ existing, incoming: files.length, max: kind === 'photo' ? state.limits.photos : state.limits.videos, kind });
  if (!check.ok) { setState((s) => ({ ...s, error: check.message })); return; }
  setState((s) => ({ ...s, error: null }));
  const jobs = files.map(newJob);
  jobs.forEach((j) => activeMap.set(j.id, { controller: new AbortController(), day }));
  setUploads((p) => [...p, ...jobs.map((j) => makeTask(j, kind))]);
  const ctx: RunCtx = { day, kind, limits: state.limits, activeMap, dayRef, setUploads, setState };
  await runPool(jobs, CONCURRENCY, (job) => executeUploadJob(ctx, job));
};

const abortActive = (activeMap: Map<string, ActiveUpload>, localId: string) => {
  const active = activeMap.get(localId);
  if (!active) return;
  active.controller.abort();
  if (active.serverId) void deleteMediaOne(active.day, active.serverId).catch(() => undefined);
};

const runRemove = async (
  day: string, ids: readonly string[],
  setBusy: (v: boolean) => void, setState: React.Dispatch<React.SetStateAction<DayState>>,
) => {
  if (ids.length === 0) return;
  setBusy(true);
  try {
    const removed = await deleteChunks(day, ids);
    setState((s) => ({ ...s, error: null, items: s.items.filter((i) => !removed.has(i.id)) }));
  } catch (err) { setState((s) => ({ ...s, error: mediaErrorMessage(err) })); } finally { setBusy(false); }
};

const useMediaActions = (day: string, state: DayState, setState: React.Dispatch<React.SetStateAction<DayState>>) => {
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [busy, setBusy] = useState(false);
  const activeRef = useRef<Map<string, ActiveUpload>>(new Map());
  const dayRef = useRef(day);
  dayRef.current = day;
  const addFiles = useCallback((kind: DiaryMediaKind, files: File[]) =>
    startAddFiles(day, kind, files, state, uploads, activeRef.current, dayRef, setUploads, setState),
  [day, state, uploads, setState]);
  const cancelUpload = useCallback((id: string) => abortActive(activeRef.current, id), []);
  const removeIds = useCallback((ids: readonly string[]) => runRemove(day, ids, setBusy, setState), [day, setState]);
  return { uploads, busy, addFiles, cancelUpload, removeIds };
};

export const useDiaryMedia = (day: string, enabled: boolean) => {
  const [state, setState] = useDayMediaLoader(day, enabled);
  const actions = useMediaActions(day, state, setState);
  return { ...state, ...actions };
};
