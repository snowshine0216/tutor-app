// Runs and replays each sheet through the app's own explainSheet (T148, no database).
import { createHash } from 'node:crypto';
import { resolveProfile, type Entry, type ResolvedProfile } from '@tutor/shared';
import type { BrainProvider, CompleteRequest, CompleteResult, Effort } from '../../../../backend/src/brain/types';
import { pickPrompt } from '../../../../backend/src/brain/pick-prompt';
import { alignExplanations } from '../../../../backend/src/brain/explain';
import { parseExplain } from '../../../../backend/src/brain/parse';
import { explainSheet } from '../../../../backend/src/memory/explain-notes';
import type { UsageRow } from '../../../../backend/src/usage/ledger';
import type { RecordedCall } from '../replies';
import { entriesForSheet } from './cases';
import { checkExplainCase } from './checks';
import type { CheckedExplainCase, ExplainNoteDef, ExplainSheetDef, PickCallRecord, RecordedSheet } from './types';

export const digestOf = (text: string): string => createHash('sha256').update(text).digest('hex');

const isError = (c: RecordedCall): c is { error: string } => 'error' in c;

/** The explanations as the model sent them in its last reply, before the app's clean-up. */
const sentBy = (calls: readonly RecordedCall[], count: number) => {
  const last = calls.at(-1);
  return last && !isError(last) ? alignExplanations(parseExplain(last.text), count) : [];
};

type SheetOutput = Awaited<ReturnType<typeof explainSheet>>;
const checkSheet = (sheet: ExplainSheetDef, out: SheetOutput, calls: readonly RecordedCall[]) => {
  const sent = sentBy(calls, sheet.cases.length);
  return sheet.cases.map((item, k) => checkExplainCase({ item, sheetId: sheet.id, chosen: out.chosen[k].notes, exp: out.explanations[k], sent: sent[k] }));
};

const explainInputsOf = (sheet: ExplainSheetDef) =>
  sheet.cases.map((c) => ({
    question: c.question, student: c.student, correct: c.correct,
    skill: c.skill, ...(c.options ? { options: c.options } : {}),
  }));

const pickDigestMap = (sheet: ExplainSheetDef, entries: readonly Entry[], profile: ResolvedProfile) => {
  const offered = entries.filter((e) => e.subject === sheet.subject).map(({ id, topic, note }) => ({ id, title: topic, body: note }));
  return new Map(sheet.cases.map((c, itemIndex) => [
    digestOf(pickPrompt(sheet.subject, offered, { question: c.question, skill: c.skill }, profile)),
    { itemIndex, caseId: c.id },
  ]));
};

const callWithRecord = async (p: BrainProvider, req: CompleteRequest, bucket: RecordedCall[]): Promise<CompleteResult> => {
  try {
    const r = await p.complete(req);
    bucket.push(r);
    return r;
  } catch (e) {
    bucket.push({ error: (e as Error).message });
    throw e;
  }
};

const capturingProvider = (
  provider: BrainProvider,
  pickMap: ReadonlyMap<string, { itemIndex: number; caseId: string }>,
  pickByDigest: Map<string, PickCallRecord>,
  explainState: { digest: string; calls: RecordedCall[] },
): BrainProvider => ({
  id: provider.id, model: provider.model,
  complete: (req) => {
    const digest = digestOf(req.prompt);
    const hit = pickMap.get(digest);
    if (!hit) { explainState.digest = digest; return callWithRecord(provider, req, explainState.calls); }
    const existing = pickByDigest.get(digest) ?? { itemIndex: hit.itemIndex, caseId: hit.caseId, promptDigest: digest, calls: [] };
    pickByDigest.set(digest, existing);
    return callWithRecord(provider, req, existing.calls);
  },
});

export const runSheetLive = async (
  sheet: ExplainSheetDef, notes: readonly ExplainNoteDef[], provider: BrainProvider,
  effort: Effort, now: () => Date, profile: ResolvedProfile = resolveProfile(),
): Promise<{ recorded: RecordedSheet; checked: CheckedExplainCase[]; usage: UsageRow[] }> => {
  const entries = entriesForSheet(notes, sheet);
  const pickByDigest = new Map<string, PickCallRecord>();
  const explainState = { digest: '', calls: [] as RecordedCall[] };
  const usage: UsageRow[] = [];
  const capturing = capturingProvider(provider, pickDigestMap(sheet, entries, profile), pickByDigest, explainState);
  const out = await explainSheet(
    { provider: capturing, effort, record: (r) => { usage.push(r); }, now, profile },
    { entries, subject: sheet.subject, worksheetId: sheet.id, items: explainInputsOf(sheet) },
  );
  const checked = checkSheet(sheet, out, explainState.calls);
  const pickCalls = [...pickByDigest.values()].sort((a, b) => a.itemIndex - b.itemIndex);
  const recorded: RecordedSheet = { id: sheet.id, subject: sheet.subject, model: provider.model, effort, pickCalls, explainPromptDigest: explainState.digest, explainCalls: explainState.calls };
  return { recorded, checked, usage };
};

const playCall = async (calls: readonly RecordedCall[], cursor: { i: number }, label: string): Promise<CompleteResult> => {
  const c = calls[cursor.i++];
  if (!c) throw new Error(`no recorded reply for ${label} call ${cursor.i}`);
  if (isError(c)) throw new Error(c.error);
  return c;
};

type ReplayCtx = {
  sheetId: string; rec: RecordedSheet; pickMap: ReadonlyMap<string, { itemIndex: number; caseId: string }>;
  pickByDigest: ReadonlyMap<string, PickCallRecord>; pickCursors: Map<string, { i: number }>;
  explainCursor: { i: number }; drift: string[];
};

const handleReplayCall = (ctx: ReplayCtx, prompt: string): Promise<CompleteResult> => {
  const digest = digestOf(prompt);
  const hit = ctx.pickMap.get(digest);
  if (!hit) {
    if (digest === ctx.rec.explainPromptDigest) return playCall(ctx.rec.explainCalls, ctx.explainCursor, `explain:${ctx.sheetId}`);
    const msg = `Recording is out of date: explain prompt changed for ${ctx.sheetId}`;
    ctx.drift.push(msg);
    return Promise.reject(new Error(msg));
  }
  const saved = ctx.pickByDigest.get(digest);
  if (!saved) {
    const msg = `Recording is out of date: pick prompt changed for ${hit.caseId}`;
    ctx.drift.push(msg);
    return Promise.reject(new Error(msg));
  }
  const cur = ctx.pickCursors.get(digest) ?? { i: 0 };
  ctx.pickCursors.set(digest, cur);
  return playCall(saved.calls, cur, `pick:${hit.caseId}`);
};

export const replaySheet = async (
  sheet: ExplainSheetDef, notes: readonly ExplainNoteDef[], rec: RecordedSheet,
  now: () => Date, profile: ResolvedProfile = resolveProfile(),
): Promise<{ checked: CheckedExplainCase[] } | { error: string }> => {
  const entries = entriesForSheet(notes, sheet);
  const ctx: ReplayCtx = {
    sheetId: sheet.id, rec, pickMap: pickDigestMap(sheet, entries, profile),
    pickByDigest: new Map(rec.pickCalls.map((p) => [p.promptDigest, p])),
    pickCursors: new Map(), explainCursor: { i: 0 }, drift: [],
  };
  const replayer: BrainProvider = { id: rec.model.includes('qwen') ? 'qwen' : 'deepseek', model: rec.model, complete: (req) => handleReplayCall(ctx, req.prompt) };
  try {
    const out = await explainSheet({ provider: replayer, effort: rec.effort as Effort, record: () => {}, now, profile }, { entries, subject: sheet.subject, worksheetId: sheet.id, items: explainInputsOf(sheet) });
    if (ctx.drift.length) return { error: ctx.drift[0] };
    return { checked: checkSheet(sheet, out, rec.explainCalls) };
  } catch (e) {
    return { error: ctx.drift[0] ?? (e as Error).message };
  }
};
