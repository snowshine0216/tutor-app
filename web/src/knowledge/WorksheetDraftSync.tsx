// Restores a saved worksheet draft on Dashboard mount and syncs deleted or edited questions (F158.14, F158.22).
import { useEffect, useRef } from 'react';
import { ApiError, getAttempts, type AttemptRow } from '../api';
import { getAttempt } from '../dashboard/attempt-api';
import { keptValue, useOptionalKeepStore } from '../keep';
import { attemptRowOf, syncWorksheetDraft } from './draft-rows';
import type { WorksheetDraft } from './worksheet-photos';

const DRAFT_KEY = 'worksheet.draft';
type KeepStore = NonNullable<ReturnType<typeof useOptionalKeepStore>>;
type SyncResult = { deletedIds: string[]; updated: Map<string, AttemptRow> };

const checkSingleRow = async (id: string): Promise<{ kind: 'row'; row: AttemptRow } | { kind: 'gone'; id: string } | { kind: 'skip' }> => {
  try { return { kind: 'row', row: attemptRowOf(await getAttempt(id)) }; }
  catch (err) { return err instanceof ApiError && err.status === 404 ? { kind: 'gone', id } : { kind: 'skip' }; }
};

const fetchDraftUpdates = async (selected: readonly AttemptRow[]): Promise<SyncResult> => {
  const page = await getAttempts({ size: '100' });
  const byId = new Map(page.rows.map((r) => [r.id, attemptRowOf(r)]));
  const onPage = selected.flatMap((r) => { const hit = byId.get(r.id); return hit ? [[r.id, hit] as const] : []; });
  const missing = selected.filter((r) => !byId.has(r.id));
  if (!missing.length || page.total <= page.rows.length) {
    return { deletedIds: missing.map((r) => r.id), updated: new Map(onPage) };
  }
  const checked = await Promise.all(missing.map((r) => checkSingleRow(r.id)));
  const fetched = checked.flatMap((item) => (item.kind === 'row' ? [[item.row.id, item.row] as const] : []));
  const deletedIds = checked.flatMap((item) => (item.kind === 'gone' ? [item.id] : []));
  return { deletedIds, updated: new Map([...onPage, ...fetched]) };
};

const syncStoreDraft = (store: KeepStore, draftId: string | undefined, res: SyncResult): boolean => {
  const gone = new Set(res.deletedIds);
  let changed = false;
  store.update((all) => {
    const cur = keptValue<WorksheetDraft | null>(all, DRAFT_KEY, null);
    if (!cur || cur.draftId !== draftId) return all;
    const next = syncWorksheetDraft(cur, gone, res.updated);
    if (next === cur) return all;
    changed = true;
    return { ...all, [DRAFT_KEY]: next };
  });
  return changed;
};

const hasDraftContent = (d: WorksheetDraft | null): d is WorksheetDraft =>
  Boolean(d && (d.selected.length || d.requirements.trim() || d.uploads.length));

export const WorksheetDraftSync = ({ onRestore, onPrune, onSync, revision = 0 }: {
  onRestore: (draft: WorksheetDraft) => void;
  onPrune?: (ids: string[]) => void;
  onSync?: (deletedIds: string[], updated: Map<string, AttemptRow>) => void;
  revision?: number;
}) => {
  const store = useOptionalKeepStore();
  const done = useRef(false);
  useEffect(() => {
    const draft = store ? keptValue<WorksheetDraft | null>(store.read(), DRAFT_KEY, null) : null;
    if (!done.current) { done.current = true; if (hasDraftContent(draft)) onRestore(draft); }
    if (!draft?.selected.length || !store) return undefined;
    let active = true;
    fetchDraftUpdates(draft.selected).then((res) => {
      if (!active || (!res.deletedIds.length && !res.updated.size)) return;
      const changed = syncStoreDraft(store, draft.draftId, res);
      if (res.deletedIds.length) onPrune?.(res.deletedIds);
      if (changed) onSync?.(res.deletedIds, res.updated);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};
