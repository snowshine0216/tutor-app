import { NOTE_LIMIT, reconcileMerge } from '../diary/logic';
import type { TaskPutReply } from './api';
import type { Entry } from './saving';

export type PendingNoteMerge = { sent: string; merged: string; other: string };

const isComposingNote = (entry: Entry) => Boolean(entry.held.note?.startsWith('composition'));

type FoldAcc = { note: string; tooLongOther?: string };

const foldOne = (acc: FoldAcc, merge: PendingNoteMerge): FoldAcc => {
  if (acc.tooLongOther !== undefined) return acc;
  const next = reconcileMerge(acc.note, merge.sent, merge.merged, merge.other);
  return next.length > NOTE_LIMIT ? { note: acc.note, tooLongOther: merge.other } : { note: next };
};

const finalizeMerges = (entry: Entry, currentNote: string, out: FoldAcc, latest: PendingNoteMerge): Entry => {
  if (out.tooLongOther !== undefined) {
    return {
      ...entry, pending: { ...entry.pending, note: currentNote }, pendingMerges: undefined,
      tooLongOther: out.tooLongOther, mergedNotice: true, status: 'too_long',
    };
  }
  const { note: _drop, ...otherPending } = entry.pending;
  const pending = out.note !== latest.merged ? { ...otherPending, note: out.note } : otherPending;
  return {
    ...entry, base: { ...entry.base, note: latest.merged }, pending, committedNote: undefined,
    pendingMerges: undefined, mergedNotice: true, tooLongOther: undefined,
    status: entry.status === 'too_long' ? 'idle' : entry.status,
  };
};

export const applyNoteMerges = (entry: Entry, extra: readonly PendingNoteMerge[] = []): Entry => {
  const queue = [...(entry.pendingMerges ?? []), ...extra];
  if (!queue.length) return entry;
  const pruned = queue.filter((m, i) => !queue.slice(i + 1).some((later) => later.other.includes(m.other)));
  const currentNote = entry.pending.note ?? entry.base.note;
  return finalizeMerges(entry, currentNote, pruned.reduce<FoldAcc>(foldOne, { note: currentNote }), pruned.at(-1)!);
};

export const acknowledgeNote = (entry: Entry, base: TaskPutReply): Entry => {
  if (!base.noteMerged) return { ...entry, base, tooLongOther: undefined };
  const sent = entry.sent?.note ?? entry.base.note;
  const merge: PendingNoteMerge = { sent, merged: base.note, other: base.noteOther ?? base.note };
  if (isComposingNote(entry)) {
    return {
      ...entry, sent: undefined, base: { ...base, note: entry.base.note },
      pendingMerges: [...(entry.pendingMerges ?? []), merge], mergedNotice: true,
    };
  }
  const next = applyNoteMerges({ ...entry, sent: undefined, base }, [merge]);
  return { ...next, sent: undefined, status: next.status === 'too_long' ? 'too_long' : 'saved' };
};
