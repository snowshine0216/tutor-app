// Client-side photo compression (<=1600px JPEG + <=400px thumb) and video metadata/poster extraction.
import {
  DIARY_MAX_PHOTO_BYTES,
  DIARY_MAX_THUMB_BYTES,
  DIARY_MAX_VIDEO_SEC,
  DIARY_MEDIA_MB,
  isAllowedDiaryMime,
  type DiaryMediaKind,
  type DiaryMediaLimits,
} from '@tutor/shared';

type PreparedMedia = {
  kind: DiaryMediaKind;
  mime: string;
  blob: Blob;
  thumbBlob: Blob | null;
  durationSec?: number;
};

const PHOTO_MAX_PX = 1600;
const PHOTO_THUMB_PX = 400;
const VIDEO_POSTER_PX = 480;
const METADATA_TIMEOUT_MS = 10_000;

const fitBox = (w: number, h: number, maxEdge: number): [number, number] => {
  const longest = Math.max(w, h);
  if (longest <= maxEdge || longest <= 0) return [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  const scale = maxEdge / longest;
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
};

const canvasToJpeg = (canvas: HTMLCanvasElement, quality: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片压缩失败'))), 'image/jpeg', quality);
  });

const encodeBoundedJpeg = async (
  source: CanvasImageSource, srcW: number, srcH: number, maxEdge: number, maxBytes: number, qualities: readonly number[],
): Promise<Blob> => {
  const [w, h] = fitBox(srcW, srcH, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片压缩');
  ctx.drawImage(source, 0, 0, w, h);
  let last: Blob | null = null;
  for (const q of qualities) {
    last = await canvasToJpeg(canvas, q);
    if (last.size <= maxBytes) return last;
  }
  if (last && last.size <= maxBytes) return last;
  throw new Error('压缩后图片仍然太大，请换一张');
};

const loadImage = (file: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('无法读取这张图片')); };
    img.src = url;
  });

export const preparePhoto = async (file: File): Promise<PreparedMedia> => {
  if (!isAllowedDiaryMime('photo', file.type)) throw new Error('只支持 JPG、PNG 或 WebP 图片');
  const img = await loadImage(file);
  const blob = await encodeBoundedJpeg(img, img.naturalWidth, img.naturalHeight, PHOTO_MAX_PX, DIARY_MAX_PHOTO_BYTES, [0.82, 0.7, 0.55, 0.4]);
  const thumbBlob = await encodeBoundedJpeg(img, img.naturalWidth, img.naturalHeight, PHOTO_THUMB_PX, DIARY_MAX_THUMB_BYTES, [0.75, 0.6, 0.45]);
  return { kind: 'photo', mime: 'image/jpeg', blob, thumbBlob };
};

const waitVideoEvent = (video: HTMLVideoElement, event: 'loadedmetadata' | 'loadeddata' | 'seeked', errMsg: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => { cleanup(); reject(new Error(errMsg)); }, METADATA_TIMEOUT_MS);
    const ok = () => { cleanup(); resolve(); };
    const bad = () => { cleanup(); reject(new Error(errMsg)); };
    const cleanup = () => { window.clearTimeout(timer); video.removeEventListener(event, ok); video.removeEventListener('error', bad); };
    video.addEventListener(event, ok, { once: true });
    video.addEventListener('error', bad, { once: true });
  });

const waitDecodedFrame = async (video: HTMLVideoElement): Promise<void> => {
  if (video.readyState < 2) await waitVideoEvent(video, 'loadeddata', 'poster timeout');
  const target = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(0.1, video.duration / 4) : 0;
  if (target > 0 && Math.abs(video.currentTime - target) > 0.001) {
    video.currentTime = target;
    await waitVideoEvent(video, 'seeked', 'poster timeout');
  }
};

const tryExtractPoster = async (video: HTMLVideoElement): Promise<Blob | null> => {
  try {
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return null;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    await waitDecodedFrame(video);
    return await encodeBoundedJpeg(video, video.videoWidth, video.videoHeight, VIDEO_POSTER_PX, DIARY_MAX_THUMB_BYTES, [0.75, 0.55, 0.4]);
  } catch {
    return null;
  }
};

const readVideoPrepared = async (video: HTMLVideoElement, file: File, limits: DiaryMediaLimits): Promise<PreparedMedia> => {
  await waitVideoEvent(video, 'loadedmetadata', '无法读取视频信息，请换一个文件');
  const durationSec = video.duration;
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new Error('无法读取视频时长');
  if (durationSec > (limits.maxVideoSec || DIARY_MAX_VIDEO_SEC)) throw new Error('视频超过 2 分钟上限');
  const thumbBlob = await tryExtractPoster(video);
  return { kind: 'video', mime: file.type, blob: file, durationSec, thumbBlob };
};

export const prepareVideo = async (file: File, limits: DiaryMediaLimits): Promise<PreparedMedia> => {
  if (!isAllowedDiaryMime('video', file.type)) throw new Error('只支持 MP4、MOV 或 WebM 视频');
  if (file.size > limits.maxVideoBytes) throw new Error(`视频超过 ${Math.round(limits.maxVideoBytes / DIARY_MEDIA_MB)} MB 上限`);
  const url = URL.createObjectURL(file);
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: url });
  try {
    return await readVideoPrepared(video, file, limits);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
};
