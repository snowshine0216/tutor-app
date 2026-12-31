// The binding a save may carry (never the voice payload): validated against the staged crop before any write.
import { z } from 'zod';
import type { Db } from '../store/db';
import { requireOccurrence, requireQuestion } from './occurrences';
import { FigureError, linkAttempt, resolveBinding, type Binding, type Resolved } from './store';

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

// Inside the attempts' transaction: link each saved attempt, returning replaced figure ids to prune.
export const linkAll = (db: Db, attemptIds: readonly string[], resolved: readonly (Resolved | undefined)[]): string[] =>
  attemptIds.flatMap((id, i) => {
    const r = resolved[i];
    const replaced = r ? linkAttempt(db, id, r) : undefined;
    return replaced ? [replaced] : [];
  });
