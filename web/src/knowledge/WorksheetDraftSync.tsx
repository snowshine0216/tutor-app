// Restores a saved worksheet draft on Dashboard mount and removes deleted questions (F158.14).
import { useEffect, useRef } from 'react';
import { ApiError, getAttempts, type AttemptRow } from '../api';
import { getAttempt } from '../dashboard/attempt-api';
import { keptValue, useOptionalKeepStore } from '../keep';
import { removeIdsFromDraft, type WorksheetDraft } from './worksheet-photos';

const DRAFT_KEY = 'worksheet.draft';
type KeepStore = NonNullable<ReturnType<typeof useOptionalKeepStore>>;

const findDeletedIds = async (selected: readonly AttemptRow[]): Promise<string[]> => {
  const page = await getAttempts({ size: '100' });
  const live = new Set(page.rows.map((r) => r.id));
  const candidates = selected.filter((r) => !live.has(r.id));
  if (!candidates.length || page.total <= page.rows.length) return candidates.map((r) => r.id);
  const checked = await Promise.all(candidates.map(async (r) => {
    try { await getAttempt(r.id); return null; }
    catch (err) { return err instanceof ApiError && err.status === 404 ? r.id : null; }
  }));
  return checked.filter((id): id is string => id !== null);
};

const pruneStoreDraft = (store: KeepStore, ids: readonly string[]) => {
  const gone = new Set(ids);
  store.update((all) => {
    const cur = keptValue<WorksheetDraft | null>(all, DRAFT_KEY, null);
    if (!cur) return all;
    const next = removeIdsFromDraft(cur, gone);
    return next === cur ? all : { ...all, [DRAFT_KEY]: next };
  });
};

const hasDraftContent = (d: WorksheetDraft | null): d is WorksheetDraft =>
  Boolean(d && (d.selected.length || d.requirements.trim() || d.uploads.length));

export const WorksheetDraftSync = ({ onRestore, onPrune, revision = 0 }: {
  onRestore: (draft: WorksheetDraft) => void; onPrune?: (ids: string[]) => void; revision?: number;
}) => {
  const store = useOptionalKeepStore();
  const done = useRef(false);
  useEffect(() => {
    const draft = store ? keptValue<WorksheetDraft | null>(store.read(), DRAFT_KEY, null) : null;
    if (!done.current) { done.current = true; if (hasDraftContent(draft)) onRestore(draft); }
    if (!draft?.selected.length || !store) return undefined;
    let active = true;
    findDeletedIds(draft.selected).then((ids) => {
      if (!active || !ids.length) return;
      pruneStoreDraft(store, ids);
      onPrune?.(ids);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};
