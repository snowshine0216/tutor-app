// Soft deletion of an attempt revokes its crop over the durable item identity (T107 review #8): the source photo (or the
// scope when none), the occurrence id and the figure content hash. Superseded attempts of the same item are hidden behind
// the visible one, so they lose their link with it; a different item, or the same stem with a different figure, is untouched.
import type { Db } from '../store/db';
import { pruneFigures } from './store';

type Link = { attempt_id: string; figure_id: string | null };

export const SAME_ITEM = `SELECT af2.attempt_id, af2.figure_id FROM attempt_figures af1
  LEFT JOIN attempt_figure_sources s1 ON s1.attempt_id=af1.attempt_id
  JOIN attempt_figures af2 ON af2.n=af1.n AND af2.part=af1.part AND af2.hash=af1.hash
  LEFT JOIN attempt_figure_sources s2 ON s2.attempt_id=af2.attempt_id
  WHERE af1.attempt_id=? AND af1.hash<>'' AND COALESCE(s2.source, af2.scope)=COALESCE(s1.source, af1.scope)`;

// The files to delete after COMMIT are returned; a crop still linked by an unrelated attempt keeps its file.
export const revokeAndPrune = (db: Db, attemptIds: readonly string[], sql: string): string[] => {
  const sameItem = db.prepare(sql);
  const own = db.prepare('SELECT attempt_id, figure_id FROM attempt_figures WHERE attempt_id=?');
  const links = attemptIds.flatMap((id) => [...(sameItem.all(id) as Link[]), ...(own.all(id) as Link[])]);
  const figures = [...new Set(links.flatMap((l) => (l.figure_id ? [l.figure_id] : [])))];
  const unlink = db.prepare('UPDATE attempt_figures SET figure_id=NULL WHERE attempt_id=?');
  [...new Set(links.map((l) => l.attempt_id))].forEach((id) => unlink.run(id));
  figures.forEach((id) => db.prepare('UPDATE attempt_figures SET figure_id=NULL WHERE figure_id=?').run(id)); // one crop shared by a retry's saves
  return pruneFigures(db, figures);
};
