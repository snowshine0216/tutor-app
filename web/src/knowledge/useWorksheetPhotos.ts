// State hook for reference photos and continuous draft persistence in 生成练习单 (T158).
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSettings, type AttemptRow } from '../api';
import { useKept } from '../keep';
import { shrinkPhoto } from '../photo';
import {
  addUploadFiles, buildPracticePhotos, gradingModelName, groupSavedPhotos, MAX_WORKSHEET_PHOTOS,
  nextTickedUrl, pruneTickedUrls, uploadSummaryMessage, type KeptPracticePhotos, type UploadedWorksheetPhoto, type WorksheetDraft,
} from './worksheet-photos';

type DraftMeta = Omit<WorksheetDraft, 'selected' | 'tickedUrls' | 'uploads'>;
const DEFAULT_OPTIONS = { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true };
const newToken = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `wp-${Date.now()}-${Math.random()}`);

const freshDraft = (selected: AttemptRow[]): WorksheetDraft => ({
  draftId: newToken(), selected, count: Math.max(6, selected.length), difficulty: 'progressive', requirements: '', options: DEFAULT_OPTIONS,
  tickedUrls: [], uploads: [],
});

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

const storeSubmit = (
  mistakes: AttemptRow[],
  meta: DraftMeta,
  state: { draftId: string; groups: ReturnType<typeof groupSavedPhotos>; tickedUrls: string[]; uploads: UploadedWorksheetPhoto[] },
  setDraft: (d: WorksheetDraft | null) => void,
  setKeptPhotos: (p: KeptPracticePhotos) => void,
): { draftId: string; photoToken?: string } => {
  setDraft({ draftId: state.draftId, ...meta, selected: mistakes, tickedUrls: state.tickedUrls, uploads: state.uploads });
  const photos = buildPracticePhotos(state.groups, state.tickedUrls, state.uploads);
  if (!photos.length) { setKeptPhotos(null); return { draftId: state.draftId }; }
  const token = newToken();
  setKeptPhotos({ token, photos });
  return { draftId: state.draftId, photoToken: token };
};

const useDraftUploads = (
  mistakes: AttemptRow[] | undefined,
  liveTicked: string[],
  uploads: UploadedWorksheetPhoto[],
  updateDraft: (fn: (d: WorksheetDraft) => WorksheetDraft) => void,
) => {
  const [photoError, setPhotoError] = useState('');
  const [readingPhotos, setReadingPhotos] = useState(false);
  const uploadSeq = useRef(0);
  const uploadFiles = async (files: File[]) => {
    if (!mistakes) return;
    setReadingPhotos(true);
    const room = MAX_WORKSHEET_PHOTOS - liveTicked.length - uploads.length;
    const res = await addUploadFiles(files, room, shrinkPhoto, () => `up-${Date.now()}-${++uploadSeq.current}`);
    setReadingPhotos(false);
    if (res.added.length) updateDraft((d) => ({ ...d, uploads: [...d.uploads, ...res.added] }));
    setPhotoError(uploadSummaryMessage(res));
  };
  const removeUpload = (id: string) => {
    setPhotoError('');
    updateDraft((d) => ({ ...d, uploads: d.uploads.filter((u) => u.id !== id) }));
  };
  return { photoError, setPhotoError, readingPhotos, uploadFiles, removeUpload };
};

const useSyncDraftSelection = (
  mistakes: AttemptRow[] | undefined,
  photoGroups: ReturnType<typeof groupSavedPhotos>,
  setDraft: (fn: (prev: WorksheetDraft | null) => WorksheetDraft | null) => void,
) => {
  useEffect(() => {
    if (!mistakes) return;
    setDraft((prev) => {
      if (!prev) return prev;
      const pruned = pruneTickedUrls(prev.tickedUrls, photoGroups);
      const sameSel = prev.selected.length === mistakes.length && prev.selected.every((x, i) => x === mistakes[i]);
      return sameSel && pruned.length === prev.tickedUrls.length ? prev : { ...prev, selected: mistakes, tickedUrls: pruned };
    });
  }, [mistakes, photoGroups, setDraft]);
};

const makePrepareSubmit = (
  mistakes: AttemptRow[] | undefined, draft: WorksheetDraft | null, photoGroups: ReturnType<typeof groupSavedPhotos>,
  liveTicked: string[], uploads: UploadedWorksheetPhoto[], setDraft: (d: WorksheetDraft | null) => void, setKeptPhotos: (p: KeptPracticePhotos) => void,
) => (meta: DraftMeta) => (mistakes ? storeSubmit(mistakes, meta, { draftId: draft?.draftId ?? newToken(), groups: photoGroups, tickedUrls: liveTicked, uploads }, setDraft, setKeptPhotos) : undefined);

export const useWorksheetPhotos = (mistakes?: AttemptRow[]) => {
  const [draft, setDraft] = useKept<WorksheetDraft | null>('worksheet.draft', null);
  const [, setKeptPhotos] = useKept<KeptPracticePhotos>('practice.photos', null);
  const gradingModel = useGradingModel(Boolean(mistakes));
  const photoGroups = useMemo(() => (mistakes ? groupSavedPhotos(mistakes) : []), [mistakes]);
  const liveTicked = useMemo(() => pruneTickedUrls(draft?.tickedUrls ?? [], photoGroups), [draft?.tickedUrls, photoGroups]);
  const uploads = draft?.uploads ?? [];
  const updateDraft = (fn: (d: WorksheetDraft) => WorksheetDraft) => { if (mistakes) setDraft((p) => fn(p ? { ...p, selected: mistakes } : freshDraft(mistakes))); };
  useSyncDraftSelection(mistakes, photoGroups, setDraft);
  const up = useDraftUploads(mistakes, liveTicked, uploads, updateDraft);
  const togglePhoto = (url: string) => { up.setPhotoError(''); updateDraft((d) => ({ ...d, tickedUrls: nextTickedUrl(pruneTickedUrls(d.tickedUrls, photoGroups), url, d.uploads.length) })); };
  const prepareSubmit = makePrepareSubmit(mistakes, draft, photoGroups, liveTicked, uploads, setDraft, setKeptPhotos);
  return {
    restore: mistakes ? draft : null, photoGroups, tickedUrls: liveTicked, uploads, ...up, gradingModel,
    togglePhoto, setMeta: (patch: Partial<DraftMeta>) => updateDraft((d) => ({ ...d, ...patch })),
    clearDraft: () => { if (mistakes) setDraft(null); }, prepareSubmit,
  };
};
