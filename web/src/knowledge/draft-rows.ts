// Pure helpers to keep worksheet.draft selected rows in sync with server/local edits (F158.22).
import type { AttemptRow } from '../api';
import { canPickForPractice } from '../dashboard/selection';
import { groupSavedPhotos, pruneTickedUrls, type WorksheetDraft } from './worksheet-photos';

export const rowSignature = (r: AttemptRow): string => JSON.stringify([
  r.id, r.subject, r.day, r.skill, r.question, r.student, r.correct, r.right, r.err, r.added ?? '', r.photo?.url ?? '',
]);

export const attemptRowOf = (row: AttemptRow & { topics?: number[] }): AttemptRow => {
  const { topics: _topics, ...clean } = row;
  return clean;
};

export const applyRowSync = (
  rows: readonly AttemptRow[],
  deletedIds: ReadonlySet<string>,
  updated: ReadonlyMap<string, AttemptRow>,
): AttemptRow[] => {
  let changed = false;
  const next = rows.flatMap((r) => {
    if (deletedIds.has(r.id)) { changed = true; return []; }
    const fresh = updated.get(r.id);
    if (fresh && rowSignature(fresh) !== rowSignature(r)) { changed = true; return [fresh]; }
    return [r];
  });
  return changed ? next : (rows as AttemptRow[]);
};

export const syncWorksheetDraft = (
  draft: WorksheetDraft,
  deletedIds: ReadonlySet<string>,
  updated: ReadonlyMap<string, AttemptRow>,
): WorksheetDraft => {
  const selected = applyRowSync(draft.selected, deletedIds, updated);
  if (selected === draft.selected) return draft;
  const eligible = selected.filter(canPickForPractice);
  const tickedUrls = pruneTickedUrls(draft.tickedUrls, groupSavedPhotos(eligible));
  const sameTicks = tickedUrls.length === draft.tickedUrls.length && tickedUrls.every((u, i) => u === draft.tickedUrls[i]);
  return { ...draft, selected, tickedUrls: sameTicks ? draft.tickedUrls : tickedUrls };
};

export const replaceRowInDraft = (draft: WorksheetDraft, row: AttemptRow): WorksheetDraft =>
  syncWorksheetDraft(draft, new Set(), new Map([[row.id, row]]));
