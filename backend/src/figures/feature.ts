import { isVisual, READ_PAGE_LIMIT } from '@tutor/shared';
import type { KeyedQuestion } from '../brain/reading';
import type { Db } from '../store/db';
import { latestStaged, removeFiles, resolveBinding, type Resolved } from './store';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { figureRoutes } from '../routes/figures';
import { recordOccurrences } from './occurrences';
import { revokeAndPrune, SAME_ITEM } from './revoke';
import { startSweeper } from './sweep';
import { resolveAll, voiceSave } from './bind';
import { healRows } from './integrity';

const followup = z.object({
  id: z.string(), question: z.string().trim().min(1).max(300),
  n: z.number().int().positive().optional(),
  auto: z.boolean().optional(),
  order: z.array(z.number().int().positive()).max(READ_PAGE_LIMIT).optional(),
});
const review = followup.pick({ id: true, n: true }).required();
const binding = { figure: z.union([z.string().min(1).max(80), z.object({ missing: z.literal(true) }).strict()]).optional() };
const schemas = { followup: followup.extend(binding), review: review.extend(binding) };

const attemptQuery = (columns: string, joins: string, includeSaved = false) =>
  `SELECT attempts.*, o.question AS original_question, o.subject AS original_subject,
    aq.kind AS added_kind, ac.ts AS check_ts,
    COALESCE(st.fail_count, 1) AS fail_count, ${columns}
    EXISTS(SELECT 1 FROM attempt_reviews ar WHERE ar.attempt_id=attempts.id) AS manual,
    EXISTS(SELECT 1 FROM deleted_attempts d WHERE d.id=attempts.id) AS deleted
    FROM attempts LEFT JOIN attempt_originals o ON o.id=attempts.id
    LEFT JOIN added_questions aq ON aq.attempt_id=attempts.id
    LEFT JOIN attempt_checks ac ON ac.attempt_id=attempts.id
    ${joins}
    LEFT JOIN attempt_stats st ON st.id=attempts.id
    ${includeSaved
      ? `WHERE aq.attempt_id IS NOT NULL OR attempts.id IN (
          SELECT a2.id FROM attempts a2 LEFT JOIN added_questions aq2 ON aq2.attempt_id=a2.id
          WHERE aq2.attempt_id IS NULL ORDER BY a2.ts DESC, a2.id DESC LIMIT ?
        ) ORDER BY ts DESC, attempts.id DESC`
      : `WHERE (aq.kind IS NULL OR aq.kind != 'saved') ORDER BY ts DESC, attempts.id DESC LIMIT ?`}`;

const ON_COLUMNS = 'af.scope AS fig_scope, af.n AS fig_n, af.part AS fig_part, af.hash AS fig_hash, af.missing AS fig_missing, af.figure_id AS fig_id, fs.source AS fig_source,';
const ON_JOINS = `LEFT JOIN attempt_figures af ON af.attempt_id=attempts.id
     LEFT JOIN attempt_figure_sources fs ON fs.attempt_id=attempts.id`;

export type FigureArg = string | { missing: true }; // a staged ref, or the explicit marker for a known visual question with no figure
// Without a ref the newest live staged crop is used; a question the photo call knew to be visual but has none is recorded as missing.
const figureFor = (db: Db, q: KeyedQuestion, lessonId: string, now: Date, arg?: FigureArg): Resolved | undefined => {
  const occ = { scope: lessonId, occ: q.n }; // a reading question's position is its occurrence id (D71)
  if (typeof arg === 'object') return { ...occ, figure: null };
  if (arg) return resolveBinding(db, lessonId, { ref: arg, occ: q.n }, now);
  return latestStaged(db, occ, now) ?? (isVisual(q.figure) ? { ...occ, figure: null, pending: true as const } : undefined);
};

export const ON = {
  enabled: true, schemas, sameItemSql: SAME_ITEM,
  attemptQuery: attemptQuery(ON_COLUMNS, ON_JOINS),
  attemptQueryWithSaved: attemptQuery(ON_COLUMNS, ON_JOINS, true),
  routes: figureRoutes, sweep: startSweeper, record: recordOccurrences, resolve: resolveAll, heal: healRows,
  save: (db: Db) => voiceSave(db, true),
  reading: figureFor, removeFiles,
  revoke: (db: Db, ids: string[]): string[] => revokeAndPrune(db, ids, SAME_ITEM),
};

// With no figure join, latestHomework masks deleted items by text alone. No crop SQL is executed.
const unchanged: typeof healRows = (_db, _dir, rows) => [...rows];
const plain: { [K in keyof typeof schemas]: z.ZodType<z.output<typeof schemas[K]>> } = { followup, review };

export const OFF = {
  enabled: false, schemas: plain, sameItemSql: null,
  attemptQuery: attemptQuery('', ''),
  attemptQueryWithSaved: attemptQuery('', '', true),
  routes: () => {}, sweep: () => () => {}, record: () => {}, resolve: () => [], revoke: () => [],
  heal: unchanged, reading: () => undefined, removeFiles: () => {},
  save: (db: Db) => voiceSave(db, false),
};

export type FigureFeature = typeof ON | typeof OFF;
export type ServerDeps = AppDeps & { figures: FigureFeature };
