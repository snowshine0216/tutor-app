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

const chunk = <T,>(arr: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, (i + 1) * size));
const runPool = async <T,>(list: readonly T[], limit: number, fn: (item: T) => Promise<void>) => {
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => { while (idx < list.length) await fn(list[idx++]); }));
};
const checkAborted = (signal: AbortSignal) => { if (signal.aborted) throw new DOMException('Upload cancelled', 'AbortError'); };
const dropServerSlot = (day: string, active: ActiveUpload) => {
  if (!active.serverId) return;
  const sid = active.serverId; active.serverId = undefined;
  void deleteMediaOne(day, sid).catch(() => undefined);
};

const putPreparedBlobs = async (
  pre: Awaited<ReturnType<typeof presignMedia>>,
  prepared: Awaited<ReturnType<typeof preparePhoto>>,
  signal: AbortSignal,
  onProgress: (pct: number) => void,
) => {
  checkAborted(signal);
  await uploadToPresignedUrl(pre.uploadUrl, pre.uploadHeaders, prepared.blob, { signal, onProgress });
  if (prepared.thumbBlob && pre.thumbUploadUrl && pre.thumbUploadHeaders) {
    checkAborted(signal);
    await uploadToPresignedUrl(pre.thumbUploadUrl, pre.thumbUploadHeaders, prepared.thumbBlob, { signal });
  }
  checkAborted(signal);
};

const uploadPrepared = async (
  targetDay: string, kind: DiaryMediaKind, file: File, limits: DiaryMediaLimits,
  active: ActiveUpload, onProgress: (pct: number) => void,
): Promise<DiaryMediaItem> => {
  const { signal } = active.controller;
  checkAborted(signal);
  const prepared = kind === 'photo' ? await preparePhoto(file) : await prepareVideo(file, limits);
  checkAborted(signal);
  const body = {
    kind, mime: prepared.mime, bytes: prepared.blob.size,
    ...(prepared.durationSec !== undefined ? { durationSec: prepared.durationSec } : {}),
    ...(prepared.thumbBlob ? { thumbBytes: prepared.thumbBlob.size } : {}),
  };
  const pre = await presignMedia(targetDay, body, signal);
  active.serverId = pre.id;
  await putPreparedBlobs(pre, prepared, signal, onProgress);
  return (await commitMedia(targetDay, pre.id, signal)).item;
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
  const [retryKey, setRetryKey] = useState(0);
  useEffect(() => {
    if (!enabled) { setState({ limits: null, items: [], error: null }); return; }
    const ac = new AbortController();
    fetchDayMedia(day, ac.signal)
      .then((res) => { if (!ac.signal.aborted) setState({ limits: res.limits, items: res.items, error: null }); })
      .catch(() => { if (!ac.signal.aborted) setState({ limits: null, items: [], error: '照片和视频没有加载出来' }); });
    return () => ac.abort();
  }, [day, enabled, retryKey]);
  const retry = useCallback(() => setRetryKey((n) => n + 1), []);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try { const res = await fetchDayMedia(day); setState({ limits: res.limits, items: res.items, error: null }); } catch { /* keep current */ }
  }, [day, enabled]);
  return [state, setState, retry, refresh] as const;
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
  if (!active || active.controller.signal.aborted) return;
  const onProgress = (progress: number) => ctx.setUploads((p) => p.map((u) => (u.id === job.id ? { ...u, progress } : u)));
  try {
    const item = await uploadPrepared(ctx.day, ctx.kind, job.file, ctx.limits, active, onProgress);
    if (ctx.dayRef.current === ctx.day && !active.controller.signal.aborted) ctx.setState((s) => ({ ...s, items: [...s.items, item] }));
  } catch (err) {
    dropServerSlot(ctx.day, active);
    if (!(err instanceof DOMException && err.name === 'AbortError')) ctx.setState((s) => ({ ...s, error: mediaErrorMessage(err) }));
  } finally {
    ctx.activeMap.delete(job.id);
    ctx.setUploads((p) => p.filter((u) => u.id !== job.id));
  }
};

const loadFreshQuota = async (day: string, kind: DiaryMediaKind, state: DayState, uploads: UploadTask[], setState: React.Dispatch<React.SetStateAction<DayState>>) => {
  const local = state.items.filter((i) => i.kind === kind).length + uploads.filter((u) => u.kind === kind).length;
  try {
    const fresh = await fetchDayMedia(day);
    setState((s) => ({ ...s, limits: fresh.limits, items: fresh.items }));
    const serverUsed = fresh.used ? (kind === 'photo' ? fresh.used.photos : fresh.used.videos) : fresh.items.filter((i) => i.kind === kind).length;
    return { limits: fresh.limits, existing: Math.max(serverUsed, local) };
  } catch { return { limits: state.limits, existing: local }; }
};

const startAddFiles = async (
  day: string, kind: DiaryMediaKind, files: File[], state: DayState, uploads: UploadTask[],
  activeMap: Map<string, ActiveUpload>, dayRef: { current: string },
  setUploads: React.Dispatch<React.SetStateAction<UploadTask[]>>,
  setState: React.Dispatch<React.SetStateAction<DayState>>,
) => {
  if (!state.limits || files.length === 0) return;
  const { limits, existing } = await loadFreshQuota(day, kind, state, uploads, setState);
  if (!limits || dayRef.current !== day) return;
  const check = checkDiaryMediaBatch({ existing, incoming: files.length, max: kind === 'photo' ? limits.photos : limits.videos, kind });
  if (!check.ok) { setState((s) => ({ ...s, error: check.message })); return; }
  setState((s) => ({ ...s, error: null }));
  const jobs = files.map(newJob);
  jobs.forEach((j) => activeMap.set(j.id, { controller: new AbortController(), day }));
  setUploads((p) => [...p, ...jobs.map((j) => makeTask(j, kind))]);
  const ctx: RunCtx = { day, kind, limits, activeMap, dayRef, setUploads, setState };
  await runPool(jobs, CONCURRENCY, (job) => executeUploadJob(ctx, job));
};

const abortActive = (activeMap: Map<string, ActiveUpload>, localId: string, setUploads: React.Dispatch<React.SetStateAction<UploadTask[]>>) => {
  const active = activeMap.get(localId); activeMap.delete(localId);
  setUploads((p) => p.filter((u) => u.id !== localId));
  if (!active) return;
  active.controller.abort(); dropServerSlot(active.day, active);
};

const runRemove = async (
  day: string, ids: readonly string[],
  setBusy: (v: boolean) => void, setState: React.Dispatch<React.SetStateAction<DayState>>,
) => {
  if (ids.length === 0) return;
  setBusy(true);
  try {
    await deleteChunks(day, ids);
    const gone = new Set(ids);
    setState((s) => ({ ...s, error: null, items: s.items.filter((i) => !gone.has(i.id)) }));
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
  const cancelUpload = useCallback((id: string) => abortActive(activeRef.current, id, setUploads), []);
  const removeIds = useCallback((ids: readonly string[]) => runRemove(day, ids, setBusy, setState), [day, setState]);
  return { uploads, busy, addFiles, cancelUpload, removeIds };
};

export const useDiaryMedia = (day: string, enabled: boolean) => {
  const [state, setState, retry, refresh] = useDayMediaLoader(day, enabled);
  const actions = useMediaActions(day, state, setState);
  return { ...state, ...actions, retry, refresh };
};
