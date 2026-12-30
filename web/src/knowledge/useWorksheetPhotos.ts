// State hook for reference photos and continuous draft persistence in 生成练习单 (T158).
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSettings, type AttemptRow } from '../api';
import { canPickForPractice } from '../dashboard/selection';
import { useKept } from '../keep';
import { shrinkPhoto } from '../photo';
import { newClientUuid } from '../today/write-meta';
import {
  addUploadFiles, applyWorksheetUploads, buildPracticePhotos, decReading, gradingModelName, groupSavedPhotos, incReading,
  isDraftReading, MAX_WORKSHEET_PHOTOS, nextTickedUrl, pruneTickedUrls, uploadSummaryMessage,
  type KeptPracticePhotos, type UploadedWorksheetPhoto, type WorksheetDraft,
} from './worksheet-photos';

type DraftMeta = Omit<WorksheetDraft, 'selected' | 'tickedUrls' | 'uploads'>;
const DEFAULT_OPTIONS = { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true };
const newToken = () => newClientUuid();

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

const runDraftUpload = async (
  files: File[],
  startedId: string,
  room: number,
  setDraft: (fn: (prev: WorksheetDraft | null) => WorksheetDraft | null) => void,
) => {
  const res = await addUploadFiles(files, room, shrinkPhoto, newClientUuid);
  let applied = false;
  setDraft((p) => { const r = applyWorksheetUploads(p, startedId, res.added); applied = r.applied; return r.next; });
  return { applied, error: uploadSummaryMessage(res) };
};

const useDraftUploads = (
  mistakes: AttemptRow[] | undefined, liveTicked: string[], uploads: UploadedWorksheetPhoto[],
  draft: WorksheetDraft | null, setDraft: (fn: (prev: WorksheetDraft | null) => WorksheetDraft | null) => void,
) => {
  const [photoError, setPhotoError] = useState('');
  const [readingMap, setReadingMap] = useKept<Record<string, number>>('worksheet.reading', {});
  const readingPhotos = isDraftReading(readingMap, draft?.draftId);
  const activeRef = useRef(true);
  useEffect(() => { activeRef.current = true; return () => { activeRef.current = false; }; }, []);
  const uploadFiles = async (files: File[]) => {
    if (!mistakes) return;
    const startedId = draft?.draftId ?? newClientUuid();
    if (!draft) setDraft((p) => p ?? { ...freshDraft(mistakes), draftId: startedId });
    setReadingMap((m) => incReading(m, startedId));
    try {
      const out = await runDraftUpload(files, startedId, MAX_WORKSHEET_PHOTOS - liveTicked.length - uploads.length, setDraft);
      if (activeRef.current && out.applied) setPhotoError(out.error);
    } finally { setReadingMap((m) => decReading(m, startedId)); }
  };
  const removeUpload = (id: string) => { setPhotoError(''); setDraft((p) => (p ? { ...p, uploads: p.uploads.filter((u) => u.id !== id) } : p)); };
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
      const eligiblePrev = prev.selected.filter(canPickForPractice);
      const sameSel = eligiblePrev.length === mistakes.length && eligiblePrev.every((x, i) => x === mistakes[i]);
      const nextSelected = sameSel ? prev.selected : mistakes;
      return sameSel && pruned.length === prev.tickedUrls.length ? prev : { ...prev, selected: nextSelected, tickedUrls: pruned };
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
  const up = useDraftUploads(mistakes, liveTicked, uploads, draft, setDraft);
  const togglePhoto = (url: string) => { up.setPhotoError(''); updateDraft((d) => ({ ...d, tickedUrls: nextTickedUrl(pruneTickedUrls(d.tickedUrls, photoGroups), url, d.uploads.length) })); };
  const prepareSubmit = makePrepareSubmit(mistakes, draft, photoGroups, liveTicked, uploads, setDraft, setKeptPhotos);
  return {
    restore: mistakes ? draft : null, photoGroups, tickedUrls: liveTicked, uploads, ...up, gradingModel,
    togglePhoto, setMeta: (patch: Partial<DraftMeta>) => updateDraft((d) => ({ ...d, ...patch })),
    clearDraft: () => { if (mistakes) setDraft(null); }, prepareSubmit,
  };
};
