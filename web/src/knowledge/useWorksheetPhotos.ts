// State hook for reference photos and draft persistence in 生成练习单 (T158).
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSettings, type AttemptRow } from '../api';
import { useKept } from '../keep';
import { shrinkPhoto } from '../photo';
import {
  addUploadFiles, buildPracticePhotos, draftMatchesMistakes, gradingModelName, groupSavedPhotos,
  MAX_WORKSHEET_PHOTOS, PHOTO_READ_ERROR, type KeptPracticePhotos, type UploadedWorksheetPhoto, type WorksheetDraft,
} from './worksheet-photos';

const newToken = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `wp-${Date.now()}-${Math.random()}`);
const nextTicked = (prev: string[], url: string, uploadCount: number) =>
  (prev.includes(url) ? prev.filter((u) => u !== url) : prev.length + uploadCount >= MAX_WORKSHEET_PHOTOS ? prev : [...prev, url]);

const useGradingModel = (enabled: boolean) => {
  const [name, setName] = useState('');
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    getSettings().then((res) => { if (active) setName(gradingModelName(res)); }).catch(() => undefined);
    return () => { active = false; };
  }, [enabled]);
  return name;
};

const useUploadList = (initial: UploadedWorksheetPhoto[], tickedCount: number) => {
  const [uploads, setUploads] = useState<UploadedWorksheetPhoto[]>(initial);
  const [photoError, setPhotoError] = useState('');
  const [readingPhotos, setReadingPhotos] = useState(false);
  const uploadSeq = useRef(0);
  const uploadFiles = async (files: File[]) => {
    setReadingPhotos(true);
    const res = await addUploadFiles(files, MAX_WORKSHEET_PHOTOS - tickedCount - uploads.length, shrinkPhoto, () => `up-${Date.now()}-${++uploadSeq.current}`);
    setReadingPhotos(false);
    if (res.added.length) setUploads((prev) => [...prev, ...res.added]);
    setPhotoError(res.failed ? PHOTO_READ_ERROR : '');
  };
  const removeUpload = (id: string) => { setPhotoError(''); setUploads((prev) => prev.filter((u) => u.id !== id)); };
  return { uploads, photoError, setPhotoError, readingPhotos, uploadFiles, removeUpload };
};

const storeSubmit = (
  mistakes: AttemptRow[],
  meta: Omit<WorksheetDraft, 'selected' | 'tickedUrls' | 'uploads'>,
  state: { groups: ReturnType<typeof groupSavedPhotos>; tickedUrls: string[]; uploads: UploadedWorksheetPhoto[] },
  setDraft: (d: WorksheetDraft | null) => void,
  setKeptPhotos: (p: KeptPracticePhotos) => void,
): string | undefined => {
  setDraft({ ...meta, selected: mistakes, tickedUrls: state.tickedUrls, uploads: state.uploads });
  const photos = buildPracticePhotos(state.groups, state.tickedUrls, state.uploads);
  if (!photos.length) { setKeptPhotos(null); return undefined; }
  const token = newToken();
  setKeptPhotos({ token, photos });
  return token;
};

export const useWorksheetPhotos = (mistakes?: AttemptRow[]) => {
  const [draft, setDraft] = useKept<WorksheetDraft | null>('worksheet.draft', null);
  const [, setKeptPhotos] = useKept<KeptPracticePhotos>('practice.photos', null);
  const restore = mistakes && draftMatchesMistakes(draft, mistakes) ? draft : null;
  const [tickedUrls, setTickedUrls] = useState<string[]>(restore?.tickedUrls ?? []);
  const up = useUploadList(restore?.uploads ?? [], tickedUrls.length);
  const gradingModel = useGradingModel(Boolean(mistakes));
  const photoGroups = useMemo(() => (mistakes ? groupSavedPhotos(mistakes) : []), [mistakes]);
  const togglePhoto = (url: string) => { up.setPhotoError(''); setTickedUrls((p) => nextTicked(p, url, up.uploads.length)); };
  const clearDraft = () => { if (mistakes) setDraft(null); };
  const prepareSubmit = (meta: Omit<WorksheetDraft, 'selected' | 'tickedUrls' | 'uploads'>) =>
    (mistakes ? storeSubmit(mistakes, meta, { groups: photoGroups, tickedUrls, uploads: up.uploads }, setDraft, setKeptPhotos) : undefined);
  return { restore, photoGroups, tickedUrls, ...up, gradingModel, togglePhoto, clearDraft, prepareSubmit };
};
