// Keeps photo attachments in memory for the active practice worksheet (T158).
import type { PracticePhoto } from '../api';
import { keptValue, useKept, useKeepStore, useOptionalKeepStore, type Store } from '../keep';
import { resolvePracticePhotos, shouldClearDraft, type KeptPracticePhotos, type WorksheetDraft } from '../knowledge/worksheet-photos';
import { newClientUuid } from '../today/write-meta';

const PRACTICE_REQ_KEY = 'practice.reqId';

export const usePracticeRequest = () => {
  const store = useKeepStore();
  const begin = () => {
    const id = newClientUuid();
    store.update((all: Store) => ({ ...all, [PRACTICE_REQ_KEY]: id }));
    return id;
  };
  const isCurrent = (id: string) => keptValue<string | null>(store.read(), PRACTICE_REQ_KEY, null) === id;
  return { begin, isCurrent };
};

const readDraftById = (store: ReturnType<typeof useOptionalKeepStore>, draft: WorksheetDraft | null, draftId: string | undefined) => {
  const cur = store ? keptValue<WorksheetDraft | null>(store.read(), 'worksheet.draft', null) : draft;
  return cur && draftId && cur.draftId === draftId ? cur : undefined;
};

export const usePracticePhotos = () => {
  const [keptPhotos, setKeptPhotos] = useKept<KeptPracticePhotos>('practice.photos', null);
  const [srcPhotoToken, setSrcPhotoToken] = useKept<string | null>('practice.photoToken', null);
  const [canGoBack, setCanGoBack] = useKept('practice.canGoBack', false);
  const [draft, setDraft] = useKept<WorksheetDraft | null>('worksheet.draft', null);
  const store = useOptionalKeepStore();
  const remember = (token: string | undefined, photos: readonly PracticePhoto[] | undefined) => {
    setSrcPhotoToken(token ?? null); setCanGoBack(false);
    setKeptPhotos(photos?.length && token ? { token, photos: [...photos] } : null);
  };
  const clearDraftIf = (sent: WorksheetDraft | string | undefined) => { if (sent) setDraft((cur) => (shouldClearDraft(cur, sent) ? null : cur)); };
  return {
    srcPhotoToken, canGoBack, setCanGoBack, remember, clearDraftIf,
    resolve: (token: string | undefined) => resolvePracticePhotos(token, keptPhotos),
    clearLost: () => { setKeptPhotos(null); setSrcPhotoToken(null); setCanGoBack(true); },
    snapshotDraft: (draftId: string | undefined) => readDraftById(store, draft, draftId),
  };
};
