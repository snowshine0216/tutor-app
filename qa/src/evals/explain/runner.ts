// Runs and replays each sheet through the app's own explainSheet (T148, no database).
import { createHash } from 'node:crypto';
import { resolveProfile, type Entry, type ResolvedProfile } from '@tutor/shared';
import type { BrainProvider, CompleteRequest, CompleteResult, Effort } from '../../../../backend/src/brain/types';
import { pickPrompt } from '../../../../backend/src/brain/pick-prompt';
import { explainSheet } from '../../../../backend/src/memory/explain-notes';
import type { UsageRow } from '../../../../backend/src/usage/ledger';
import type { RecordedCall } from '../replies';
import { entriesForSheet } from './cases';
import { checkExplainCase } from './checks';
import type { CheckedExplainCase, ExplainNoteDef, ExplainSheetDef, PickCallRecord, RecordedSheet } from './types';

export const digestOf = (text: string): string => createHash('sha256').update(text).digest('hex');

const isError = (c: RecordedCall): c is { error: string } => 'error' in c;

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

export const runSheetLive = async (
  sheet: ExplainSheetDef, notes: readonly ExplainNoteDef[], provider: BrainProvider,
  effort: Effort, now: () => Date, profile: ResolvedProfile = resolveProfile(),
): Promise<{ recorded: RecordedSheet; checked: CheckedExplainCase[]; usage: UsageRow[] }> => {
  const entries = entriesForSheet(notes, sheet);
  const pickMap = pickDigestMap(sheet, entries, profile);
  const pickByDigest = new Map<string, PickCallRecord>();
  const explainState = { digest: '', calls: [] as RecordedCall[] };
  const usage: UsageRow[] = [];

  const capturing: BrainProvider = {
    id: provider.id, model: provider.model,
    complete: (req) => {
      const digest = digestOf(req.prompt);
      const hit = pickMap.get(digest);
      if (!hit) {
        explainState.digest = digest;
        return callWithRecord(provider, req, explainState.calls);
      }
      const existing = pickByDigest.get(digest) ?? { itemIndex: hit.itemIndex, caseId: hit.caseId, promptDigest: digest, calls: [] };
      pickByDigest.set(digest, existing);
      return callWithRecord(provider, req, existing.calls);
    },
  };

  const out = await explainSheet(
    { provider: capturing, effort, record: (r) => { usage.push(r); }, now, profile },
    { entries, subject: sheet.subject, worksheetId: sheet.id, items: explainInputsOf(sheet) },
  );
  const pickCalls = [...pickByDigest.values()].sort((a, b) => a.itemIndex - b.itemIndex);
  const checked = sheet.cases.map((item, k) =>
    checkExplainCase({ item, sheetId: sheet.id, chosen: out.chosen[k].notes, exp: out.explanations[k] }));
  const recorded: RecordedSheet = {
    id: sheet.id, subject: sheet.subject, model: provider.model, effort,
    pickCalls, explainPromptDigest: explainState.digest, explainCalls: explainState.calls,
  };
  return { recorded, checked, usage };
};

const playCall = async (calls: readonly RecordedCall[], cursor: { i: number }, label: string): Promise<CompleteResult> => {
  const c = calls[cursor.i++];
  if (!c) throw new Error(`no recorded reply for ${label} call ${cursor.i}`);
  if (isError(c)) throw new Error(c.error);
  return c;
};

export const replaySheet = async (
  sheet: ExplainSheetDef, notes: readonly ExplainNoteDef[], rec: RecordedSheet,
  now: () => Date, profile: ResolvedProfile = resolveProfile(),
): Promise<{ checked: CheckedExplainCase[] } | { error: string }> => {
  const entries = entriesForSheet(notes, sheet);
  const pickMap = pickDigestMap(sheet, entries, profile);
  const pickByDigest = new Map(rec.pickCalls.map((p) => [p.promptDigest, p]));
  const pickCursors = new Map<string, { i: number }>();
  const explainCursor = { i: 0 };
  const drift: string[] = [];

  const replayer: BrainProvider = {
    id: rec.model.includes('qwen') ? 'qwen' : 'deepseek', model: rec.model,
    complete: (req) => {
      const digest = digestOf(req.prompt);
      const hit = pickMap.get(digest);
      if (hit) {
        const saved = pickByDigest.get(digest);
        if (!saved) {
          drift.push(`Recording is out of date: pick prompt changed for ${hit.caseId}`);
          return Promise.reject(new Error(`Recording is out of date: pick prompt changed for ${hit.caseId}`));
        }
        const cur = pickCursors.get(digest) ?? { i: 0 };
        pickCursors.set(digest, cur);
        return playCall(saved.calls, cur, `pick:${hit.caseId}`);
      }
      if (digest !== rec.explainPromptDigest) {
        const msg = `Recording is out of date: explain prompt changed for ${sheet.id}`;
        drift.push(msg);
        return Promise.reject(new Error(msg));
      }
      return playCall(rec.explainCalls, explainCursor, `explain:${sheet.id}`);
    },
  };

  try {
    const out = await explainSheet(
      { provider: replayer, effort: rec.effort as Effort, record: () => {}, now, profile },
      { entries, subject: sheet.subject, worksheetId: sheet.id, items: explainInputsOf(sheet) },
    );
    if (drift.length) return { error: drift[0] };
    const checked = sheet.cases.map((item, k) =>
      checkExplainCase({ item, sheetId: sheet.id, chosen: out.chosen[k].notes, exp: out.explanations[k] }));
    return { checked };
  } catch (e) {
    return { error: drift[0] ?? (e as Error).message };
  }
};
