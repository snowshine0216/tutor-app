// What the second reading of one photo may not lose: every question the first reply showed or named (T143).
import type { ReportPhotoReply } from './photo-call';
import { InventoryMismatch, missing, namedLabels, NoReadableQuestions, parseLessonReply, type ReadPage } from './reading-parse';

type First = { shown: boolean; named: string[]; unread: string[] };

// The first reply's own labels that this page neither shows nor lists as skipped.
const withNamed = (page: ReadPage, named: string[]): ReadPage => {
  const known = [...page.questions.map(q => q.label ?? ''), ...(page.skipped ?? [])];
  const lost = missing(named, known);
  return lost.length ? { ...page, skipped: [...(page.skipped ?? []), ...lost] } : page;
};

const retried = (page: ReadPage, first: First): ReadPage => {
  if (page.questions.length) return withNamed(page, first.named);
  if (first.shown) throw new Error('The retry lost the questions'); // callPhoto then keeps the first page
  return withNamed(page, first.named.length ? first.named : first.unread);
};

export const lessonParser = (figures: boolean) => {
  let first: First = { shown: false, named: [], unread: [] };
  return (value: unknown, report: ReportPhotoReply) => {
    const before = first;
    try { return { value: retried(parseLessonReply(value, figures, report), before) }; }
    catch (error) {
      const shown = error instanceof InventoryMismatch;
      first = { shown, named: namedLabels(value), unread: error instanceof NoReadableQuestions ? error.unread : [] };
      if (!shown) throw error;
      return { value: retried(error.partial, before), retry: 'inventory_mismatch' as const };
    }
  };
};
