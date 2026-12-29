import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply } from './api';
import {
  isDiaryComposing, MAX_DIARY_LENGTH, reconcileMerge, type DiaryDayState, type PendingMerge,
} from './logic';

export type DiaryFlightResult =
  | { req: DiaryPutBody; reply: DiaryPutReply }
  | { req: DiaryPutBody; err: unknown };

type FoldAcc = { text: string; tooLongOther?: string };

const foldOneMerge = (acc: FoldAcc, m: PendingMerge): FoldAcc => {
  if (acc.tooLongOther !== undefined) return acc;
  const merged = reconcileMerge(acc.text, m.sent, m.merged);
  return merged.length > MAX_DIARY_LENGTH ? { text: acc.text, tooLongOther: m.merged } : { text: merged };
};

export const applyPendingMerges = (cur: DiaryDayState, extra: readonly PendingMerge[] = []): DiaryDayState => {
  const queue = [...(cur.pendingMerges ?? []), ...extra];
  if (!queue.length) return cur;
  const pruned = queue.filter((m, idx) => !queue.slice(idx + 1).some((later) => later.merged.includes(m.merged)));
  const out = pruned.reduce<FoldAcc>(foldOneMerge, { text: cur.text });
  if (out.tooLongOther !== undefined) {
    return { ...cur, committed: undefined, pendingMerges: undefined, tooLongOther: out.tooLongOther, status: 'too_long', dirty: true };
  }
  const latest = pruned.at(-1)!;
  return {
    ...cur, text: out.text, serverText: latest.merged, version: latest.version,
    committed: undefined, pendingMerges: undefined, mergedNotice: true, tooLongOther: undefined,
    dirty: out.text !== latest.merged, status: out.text !== latest.merged ? 'idle' : 'saved',
  };
};

const foldMerges = (cur: DiaryDayState, ordered: readonly DiaryFlightResult[]): DiaryDayState => {
  const merges: PendingMerge[] = ordered
    .filter((r): r is { req: DiaryPutBody; reply: DiaryPutReply } => 'reply' in r && r.reply.merged)
    .map((r) => ({ sent: r.req.text, merged: r.reply.text, version: r.reply.version }));
  if (!merges.length) return cur;
  if (isDiaryComposing(cur)) {
    return { ...cur, pendingMerges: [...(cur.pendingMerges ?? []), ...merges], mergedNotice: true };
  }
  return applyPendingMerges(cur, merges);
};

const clearDoneCommitted = (cur: DiaryDayState, sent: string, serverText: string) =>
  cur.committed && (cur.committed.value === sent || cur.committed.value === serverText)
    ? undefined : cur.committed;

const handleFailure = (base: DiaryDayState, lastOk: DiaryPutReply | undefined, err: unknown): DiaryDayState => {
  if (err instanceof DiaryRequestError && err.conflict) {
    return { ...base, inFlight: undefined, dirty: true, status: 'too_long', tooLongOther: err.conflict.text };
  }
  const canAdvance = lastOk && !base.pendingMerges?.length && base.status !== 'too_long';
  return {
    ...base,
    serverText: canAdvance ? lastOk.text : base.serverText,
    version: canAdvance ? lastOk.version : base.version,
    inFlight: undefined, dirty: true, status: base.status === 'too_long' ? 'too_long' : 'failed',
  };
};

export const resolveDiaryFlight = (
  cur: DiaryDayState, ordered: readonly DiaryFlightResult[],
): { next: DiaryDayState; sendAgain: boolean } => {
  const merged = foldMerges(cur, ordered);
  if (merged.status === 'too_long') return { next: { ...merged, inFlight: undefined }, sendAgain: false };
  const final = ordered.at(-1)!;
  const lastOk = ordered.findLast((r): r is { req: DiaryPutBody; reply: DiaryPutReply } => 'reply' in r)?.reply;
  if ('err' in final) return { next: handleFailure(merged, lastOk, final.err), sendAgain: false };
  const reply = final.reply;
  const hasDeferred = Boolean(merged.pendingMerges?.length);
  const next: DiaryDayState = {
    ...merged,
    serverText: hasDeferred ? merged.serverText : reply.text,
    version: hasDeferred ? merged.version : reply.version,
    committed: clearDoneCommitted(merged, final.req.text, reply.text),
    dirty: merged.text !== reply.text || hasDeferred, inFlight: undefined,
    status: merged.text !== reply.text || hasDeferred ? 'idle' : 'saved',
    mergedNotice: reply.merged || merged.mergedNotice, tooLongOther: undefined,
  };
  return { next, sendAgain: !hasDeferred && sendableDiaryText(next) !== undefined };
};

export const sendableDiaryText = (cur: DiaryDayState): string | undefined => {
  if (!cur.dirty || cur.status === 'failed' || cur.status === 'too_long' || cur.hold === 'draft') return undefined;
  if (isDiaryComposing(cur)) {
    return cur.committed?.ready && cur.committed.value !== (cur.serverText ?? '') ? cur.committed.value : undefined;
  }
  return cur.text;
};

export const parkDiaryComposition = (cur: DiaryDayState): DiaryDayState => {
  const committed = cur.committed ? { ...cur.committed, ready: true } : undefined;
  if (!isDiaryComposing(cur)) return committed ? { ...cur, committed } : cur;
  return applyPendingMerges({ ...cur, composing: false, hold: 'draft', committed });
};

export const nextComposeStart = (cur: DiaryDayState): DiaryDayState => {
  const hold = cur.hold === 'composition-flush' ? 'composition-flush' : 'composition';
  if (cur.hold === 'draft') return { ...cur, composing: true, hold, committed: undefined };
  if (isDiaryComposing(cur)) return { ...cur, composing: true, hold };
  const committed = cur.text !== (cur.serverText ?? '') ? { value: cur.text, ready: true } : undefined;
  return { ...cur, composing: true, hold, committed };
};

export const nextTypedDiary = (cur: DiaryDayState, text: string, composing: boolean): { next: DiaryDayState; action: 'none' | 'send' | 'schedule' | 'cancel' } => {
  if (composing) {
    const hold = cur.hold === 'composition-flush' ? 'composition-flush' : 'composition';
    return { next: { ...cur, text, dirty: true, composing: true, hold }, action: 'none' };
  }
  const merged = applyPendingMerges({ ...cur, text, composing: false, hold: 'typing' });
  if (merged.status === 'too_long') return { next: merged, action: 'none' };
  const status = cur.status === 'failed' || cur.status === 'too_long' ? 'idle' : merged.status;
  const dirty = merged.text !== (merged.serverText ?? '');
  const next: DiaryDayState = { ...merged, dirty, committed: dirty ? { value: merged.text } : undefined, status };
  if (cur.hold === 'composition-flush') return { next, action: 'send' };
  return { next, action: dirty ? 'schedule' : 'cancel' };
};
