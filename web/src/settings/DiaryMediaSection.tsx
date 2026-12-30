// Parent-adjustable limits for diary photos & videos in 设置 (docs/SPEC-diary-media-r2.md §5).
import { useEffect, useState } from 'react';
import { DIARY_PHOTO_LIMIT, DIARY_VIDEO_LIMIT, DIARY_VIDEO_MB_LIMIT } from '@tutor/shared';
import type { Settings } from '../api';

type LimitKey = 'diaryMaxPhotos' | 'diaryMaxVideos' | 'diaryMaxVideoMb';

export const validateMediaLimit = (
  raw: string, min: number, max: number,
): { ok: true; value: number } | { ok: false; message: string } => {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return { ok: false, message: `请输入 ${min} 到 ${max} 的整数` };
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < min || value > max) {
    return { ok: false, message: `请输入 ${min} 到 ${max} 的整数` };
  }
  return { ok: true, value };
};

const LimitInput = ({
  label, value, min, max, onCommit, onError,
}: {
  label: string; value: number; min: number; max: number;
  onCommit: (next: number) => void; onError: (msg: string) => void;
}) => {
  const [raw, setRaw] = useState(String(value));
  useEffect(() => setRaw(String(value)), [value]);
  const blur = () => {
    const res = validateMediaLimit(raw, min, max);
    if (!res.ok) { onError(res.message); return; }
    if (res.value !== value) onCommit(res.value);
  };
  return (
    <label>
      {label}
      <input
        type="number" inputMode="numeric" min={min} max={max} step={1}
        value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={blur}
      />
    </label>
  );
};

const LimitRow = ({
  settings, onSave, onError,
}: { settings: Pick<Settings, LimitKey>; onSave: (patch: Partial<Settings>) => void; onError: (msg: string) => void }) => (
  <div className="row">
    <LimitInput label="每日最多照片数" value={settings.diaryMaxPhotos ?? DIARY_PHOTO_LIMIT.default} min={DIARY_PHOTO_LIMIT.min} max={DIARY_PHOTO_LIMIT.max} onCommit={(diaryMaxPhotos) => onSave({ diaryMaxPhotos })} onError={onError} />
    <LimitInput label="每日最多视频数" value={settings.diaryMaxVideos ?? DIARY_VIDEO_LIMIT.default} min={DIARY_VIDEO_LIMIT.min} max={DIARY_VIDEO_LIMIT.max} onCommit={(diaryMaxVideos) => onSave({ diaryMaxVideos })} onError={onError} />
    <LimitInput label="单个视频上限 (MB)" value={settings.diaryMaxVideoMb ?? DIARY_VIDEO_MB_LIMIT.default} min={DIARY_VIDEO_MB_LIMIT.min} max={DIARY_VIDEO_MB_LIMIT.max} onCommit={(diaryMaxVideoMb) => onSave({ diaryMaxVideoMb })} onError={onError} />
  </div>
);

export const DiaryMediaSection = (p: {
  settings: Pick<Settings, LimitKey>; onSave: (patch: Partial<Settings>) => void; onError: (msg: string) => void;
}) => (
  <>
    <h3>日记照片与视频</h3>
    <LimitRow settings={p.settings} onSave={p.onSave} onError={p.onError} />
    <p className="note">设为 0 可关闭新的上传，已有内容会保留并可继续查看或删除。</p>
  </>
);
