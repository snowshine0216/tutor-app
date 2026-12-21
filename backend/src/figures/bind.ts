// The binding a save may carry (never the voice payload): validated against the staged crop before any write.
import { z } from 'zod';
import type { Db } from '../store/db';
import type { ItemOccurrence } from '@tutor/shared';
import { saveAttempts, type Attempt } from '../memory/attempts';
import { FigureError, latestStaged, linkAttempt, resolveBinding, type Binding, type Resolved } from './store';

const occurrence = { n: z.number().int().positive().max(999), part: z.string().max(20).default('') };
export const bindingSchema = z.union([
  z.object({ ref: z.string().min(1).max(80), ...occurrence }).strict(),
  z.object({ missing: z.literal(true), ...occurrence }).strict(),
]);

// Payload keys that look like an attached picture but are not the staged-ref contract: rejected, never dropped.
const FOREIGN = ['diagram', 'diagrams', 'image', 'images', 'figures', 'crop', 'picture'];
export const hasForeignFigureKey = (a: unknown): boolean =>
  typeof a === 'object' && a !== null && FOREIGN.some((k) => k in a);

type Saved = { worksheetId?: string; figure?: Binding };

// All bindings are resolved first: one bad ref rejects the whole request with nothing written.
export const resolveAll = (db: Db, items: readonly Saved[], now: Date): (Resolved | undefined)[] =>
  items.map((item) => {
    if (!item.figure) return undefined;
    if (!item.worksheetId) throw new FigureError('figure_scope_mismatch');
    return resolveBinding(db, item.worksheetId, item.figure, now);
  });

// Voice homework (no ref in the payload): each saved attempt takes the newest live crop staged for its worksheet and
// exact occurrence, in the attempts' own transaction. An attempt without a staged crop is saved text-only.
export const saveWithStaged = (db: Db, list: readonly Attempt[], items: readonly (ItemOccurrence | undefined)[], now: Date): void => {
  const resolved = list.map((a, i) => {
    const item = items[i];
    if (!item || !a.worksheetId) return undefined;
    const occ = { scope: a.worksheetId, n: item.n, part: item.part };
    return latestStaged(db, occ, now) ?? (item.visual ? { ...occ, figure: null } : undefined); // a known visual question never saves as plain text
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
