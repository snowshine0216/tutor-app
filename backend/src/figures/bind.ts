// The binding a save may carry (never the voice payload): validated against the staged crop before any write.
import { z } from 'zod';
import type { Db } from '../store/db';
import type { AttemptInput, ItemOccurrence } from '@tutor/shared';
import { newId } from '../brain/call';
import { saveAttempts, toAttempt, type Attempt } from '../memory/attempts';
import { isVisualOccurrence, requireOccurrence, requireQuestion } from './occurrences';
import { FigureError, latestStaged, linkAttempt, resolveBinding, type Binding, type Resolved } from './store';

// The wire names the occurrence id only: n and part are display data the server already holds (figure_occurrences).
export const occurrenceId = z.number().int().min(0).max(99999);
export const bindingSchema = z.union([
  z.object({ ref: z.string().min(1).max(80), occ: occurrenceId }).strict(),
  z.object({ missing: z.literal(true), occ: occurrenceId }).strict(),
]);

// Payload keys that look like an attached picture but are not the staged-ref contract: rejected, never dropped.
const FOREIGN = ['diagram', 'diagrams', 'image', 'images', 'figures', 'crop', 'picture'];
export const hasForeignFigureKey = (a: unknown): boolean =>
  typeof a === 'object' && a !== null && FOREIGN.some((k) => k in a);

type Saved = { worksheetId?: string; question: string; figure?: Binding };

// All bindings are resolved first: one bad ref rejects the whole request with nothing written. The ref must belong to the
// worksheet and the occurrence it names; that occurrence must be one the server recorded, and the attempt's own question
// must be one of its recorded texts (so valid ref coordinates cannot be paired with another question's attempt).
export const resolveAll = (db: Db, items: readonly Saved[], now: Date): (Resolved | undefined)[] =>
  items.map((item) => {
    if (!item.figure) return undefined;
    if (!item.worksheetId) throw new FigureError('figure_scope_mismatch');
    const resolved = resolveBinding(db, item.worksheetId, item.figure, now);
    requireQuestion(requireOccurrence(db, item.worksheetId, item.figure.occ), item.question);
    return resolved;
  });

// Voice homework (no ref in the payload): each saved attempt takes the newest live crop staged for its worksheet and exact
// occurrence since it was recorded, in the attempts' own transaction. The occurrence must be one the server recorded and the
// attempt's question one of its texts (as for an explicit ref). A visual occurrence (the server's record, not the payload's)
// with no crop yet is saved missing and pending: the upload that completes for it links the attempt later.
export const saveWithStaged = (db: Db, list: readonly Attempt[], items: readonly (ItemOccurrence | undefined)[], now: Date): void => {
  const resolved = list.map((a, i) => {
    const item = items[i];
    if (!item || !a.worksheetId) return undefined;
    requireQuestion(requireOccurrence(db, a.worksheetId, item.occ), a.question);
    const occ = { scope: a.worksheetId, occ: item.occ };
    return latestStaged(db, occ, now) ?? (isVisualOccurrence(db, occ.scope, occ.occ) ? { ...occ, figure: null, pending: true as const } : undefined);
  });
  db.exec('BEGIN');
  try {
    saveAttempts(db, list);
    linkAll(db, list.map((a) => a.id), resolved);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

// Inside the attempts' transaction: link each saved attempt, returning replaced figure ids to prune.
export const linkAll = (db: Db, attemptIds: readonly string[], resolved: readonly (Resolved | undefined)[]): string[] =>
  attemptIds.flatMap((id, i) => {
    const r = resolved[i];
    const replaced = r ? linkAttempt(db, id, r) : undefined;
    return replaced ? [replaced] : [];
  });

// The voice tools' save (routes/voice.ts): one place builds the attempts and binds their crops.
// figures off (FIGURES_ENABLED unset): the original save, binding nothing and marking nothing missing or pending.
export const voiceSave = (db: Db, figures: boolean) => (list: readonly AttemptInput[], items: readonly (ItemOccurrence | undefined)[] = []): void => {
  const now = new Date();
  const attempts = list.map((a) => toAttempt(a, now, newId()));
  if (figures) saveWithStaged(db, attempts, items, now); else saveAttempts(db, attempts);
};
