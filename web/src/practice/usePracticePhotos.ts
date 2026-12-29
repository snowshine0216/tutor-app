// Keeps photo attachments in memory for the active practice worksheet (T158).
import type { PracticePhoto } from '../api';
import { useKept } from '../keep';
import { resolvePracticePhotos, shouldClearDraft, type KeptPracticePhotos, type WorksheetDraft } from '../knowledge/worksheet-photos';

export const usePracticePhotos = () => {
  const [keptPhotos, setKeptPhotos] = useKept<KeptPracticePhotos>('practice.photos', null);
  const [srcPhotoToken, setSrcPhotoToken] = useKept<string | null>('practice.photoToken', null);
  const [canGoBack, setCanGoBack] = useKept('practice.canGoBack', false);
  const [, setDraft] = useKept<WorksheetDraft | null>('worksheet.draft', null);

  const resolve = (token: string | undefined) => resolvePracticePhotos(token, keptPhotos);
  const remember = (token: string | undefined, photos: readonly PracticePhoto[] | undefined) => {
    setSrcPhotoToken(token ?? null);
    setCanGoBack(false);
    setKeptPhotos(photos?.length && token ? { token, photos: [...photos] } : null);
  };
  const clearLost = () => { setKeptPhotos(null); setSrcPhotoToken(null); setCanGoBack(true); };
  const clearDraftIf = (draftId: string | undefined) => {
    if (!draftId) return;
    setDraft((cur) => (shouldClearDraft(cur, draftId) ? null : cur));
  };
  return { srcPhotoToken, canGoBack, setCanGoBack, resolve, remember, clearLost, clearDraftIf };
};
