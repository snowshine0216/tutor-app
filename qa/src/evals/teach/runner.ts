// Runner for the 28 teaching-talk eval conversations: records pick, plan and speak calls with prompt digests.
// Prompt digests (sha256 hex, same scheme as retrieval-gate.ts) fail replay whenever a prompt or engine changes.
import { createHash } from 'node:crypto';
import type { BrainProvider, BrainProviderId, Effort } from '../../../../backend/src/brain/types';
import { notePicker } from '../../../../backend/src/brain/pick';
import { createPlan, createTalkSession, findNoteForItem } from '../../../../backend/src/teach';
import { subjectOfKind, type TeachItem, type TeachNote, type TeachPlan } from '@tutor/shared';
import { replayProvider, type RecordedCall } from '../replies';
import { scriptedChildTurns } from './cases';
import { checkTalk } from './checks';
import { applyRecordedGuards } from './recorded-guards';
import type { CheckedTalk, LookupTrace, TalkTranscript, TeachTalkSpec, TranscriptTurn } from './types';

type PromptDigests = { pick: string[]; plan: string[]; speak: string[]; read?: string[] };

export type TeachRecordedTalk = {
  id: string;
  caseId: string;
  provider: BrainProviderId;
  model: string;
  effort: string;
  pickCalls: RecordedCall[];
  planCalls: RecordedCall[];
  speakCalls: RecordedCall[];
  readCalls?: RecordedCall[];
  promptDigests: PromptDigests;
  fallbackPlan?: boolean;
  planProblems?: string[];
};

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

const recordingWithDigests = (p: BrainProvider) => {
  const records = new Map<number, RecordedCall>();
  const prompts = new Map<number, string>();
  const complete: BrainProvider['complete'] = async (req) => {
    const index = prompts.size;
    prompts.set(index, sha256(req.prompt));
    try {
      const r = await p.complete(req);
      records.set(index, r);
      return r;
    } catch (e) {
      records.set(index, { error: (e as Error).message });
      throw e;
    }
  };
  return { provider: { ...p, complete }, get calls() {
    return [...prompts.keys()].map((index) => records.get(index) ?? { error: 'provider reply unavailable at deadline' });
  }, get digests() { return [...prompts.values()]; } };
};

const replayWithDigests = (
  rec: TeachRecordedTalk, stage: keyof PromptDigests, calls: RecordedCall[], stale: { error?: string },
): BrainProvider => {
  const expected = rec.promptDigests?.[stage];
  const base = replayProvider({ case: rec.id, provider: rec.provider, model: rec.model, effort: rec.effort, repeat: 1, calls });
  const next = { i: 0 };
  return {
    ...base,
    complete: async (req) => {
      const idx = next.i;
      next.i += 1;
      if (!expected || expected[idx] !== sha256(req.prompt)) {
        const msg = `recording is out of date (${stage} prompt ${idx + 1} changed for ${rec.id})`;
        stale.error ??= msg;
        throw new Error(msg);
      }
      return base.complete(req);
    },
  };
};

const makeBrain = (provider: BrainProvider, effort: Effort, now: () => Date) => ({ provider, effort, record: () => {}, now });

type DriveAcc = { turns: TranscriptTurn[]; lookups: LookupTrace[] };

const stepScriptedTurn = (session: ReturnType<typeof createTalkSession>) =>
  async (accP: Promise<DriveAcc>, ev: ReturnType<typeof scriptedChildTurns>[number]): Promise<DriveAcc> => {
    const acc = await accP;
    if (session.state().status !== 'active') return acc;
    const turnIndex = acc.turns.length;
    const text = ev.type === 'child' ? ev.text : '(silence 8s)';
    const childTurn: TranscriptTurn = { role: 'child', text, stepIndex: session.state().stepIndex, event: ev.intent, ...(ev.type === 'child' ? { expectedStep: ev.expectedStep } : {}) };
    const r = await session.send(ev.type === 'child' ? { type: 'child', text: ev.text } : { type: 'silence', elapsedMs: ev.elapsedMs });
    const tutorTurns: TranscriptTurn[] = r.lines.map((l) => ({
      role: 'tutor', text: l.text, stepIndex: r.state.stepIndex, reason: l.reason,
      language: l.language, source: l.source, modelSpeech: l.modelSpeech, usedFallback: l.usedFallback, ...(l.problems.length ? { fallbackProblems: l.problems } : {}),
    }));
    const lookups: LookupTrace[] = r.lookups.map(({ trigger, query }) => ({ trigger, query, turnIndex }));
    return { turns: [...acc.turns, childTurn, ...tutorTurns], lookups: [...acc.lookups, ...lookups] };
  };

const driveTalk = async (
  spec: TeachTalkSpec, item: TeachItem, foundNoteId: number | null, plan: TeachPlan, providers: { speak: BrainProvider; read: BrainProvider }, effort: Effort, now: () => Date,
): Promise<TalkTranscript> => {
  const session = createTalkSession(item, plan, { brain: makeBrain(providers.speak, effort, now), reader: makeBrain(providers.read, effort, now), lookup: { entries: () => spec.notePool } });
  const open = await session.opening;
  const startTurns: TranscriptTurn[] = open.lines.map((l) => ({
    role: 'tutor', text: l.text, stepIndex: open.state.stepIndex, reason: l.reason, language: l.language, source: l.source, usedFallback: l.usedFallback,
  }));
  const done = await scriptedChildTurns(spec.child, plan, item, spec.id).reduce(stepScriptedTurn(session), Promise.resolve({ turns: startTurns, lookups: [] }));
  return {
    id: spec.id, caseId: spec.caseId, kind: spec.kind, child: spec.child, noteExpect: spec.noteExpect,
    expectedNoteId: spec.expectedNoteId, foundNoteId, item, plan, turns: done.turns, lookups: done.lookups, finalStatus: session.state().status,
  };
};

const failedPlanTalk = (spec: TeachTalkSpec, item: TeachItem, foundNoteId: number | null, problems: string[]): CheckedTalk => {
  const emptyPlan: TeachPlan = { noteFits: false, noteId: null, steps: [], closingQuestion: '' };
  const transcript: TalkTranscript = {
    id: spec.id, caseId: spec.caseId, kind: spec.kind, child: spec.child, noteExpect: spec.noteExpect,
    expectedNoteId: spec.expectedNoteId, foundNoteId, item, plan: emptyPlan, planProblems: problems, turns: [], lookups: [],
  };
  return { transcript, checks: checkTalk(transcript) };
};

export type CaseCacheEntry = {
  note: TeachNote | null;
  pickCalls: RecordedCall[];
  pickDigests: string[];
  plan?: TeachPlan;
  planCalls: RecordedCall[];
  planDigests: string[];
  planProblems?: string[];
};

const findAndPlan = async (spec: TeachTalkSpec, provider: BrainProvider, effort: Effort, now: () => Date): Promise<CaseCacheEntry> => {
  const pickRec = recordingWithDigests(provider);
  const pick = notePicker(makeBrain(pickRec.provider, effort, now), spec.caseId);
  const found = await findNoteForItem({ entries: () => spec.notePool, pick }, subjectOfKind(spec.kind), { question: spec.item.question, options: spec.item.options });
  const itemWithNote: TeachItem = found.note ? { ...spec.item, note: found.note } : spec.item;
  const planRec = recordingWithDigests(provider);
  const planRes = await createPlan(makeBrain(planRec.provider, effort, now), itemWithNote);
  return planRes.ok
    ? { note: found.note, pickCalls: pickRec.calls, pickDigests: pickRec.digests, plan: planRes.plan, planCalls: planRec.calls, planDigests: planRec.digests }
    : { note: found.note, pickCalls: pickRec.calls, pickDigests: pickRec.digests, planCalls: planRec.calls, planDigests: planRec.digests, planProblems: planRes.problems };
};

const failedLiveResult = (
  spec: TeachTalkSpec, itemWithNote: TeachItem, entry: CaseCacheEntry, provider: BrainProvider, effort: Effort,
) => {
  const problems = entry.planProblems ?? ['plan failed'];
  return {
    checked: failedPlanTalk(spec, itemWithNote, entry.note?.id ?? null, problems),
    recorded: {
      id: spec.id, caseId: spec.caseId, provider: provider.id, model: provider.model, effort,
      pickCalls: entry.pickCalls, planCalls: entry.planCalls, speakCalls: [],
      promptDigests: { pick: entry.pickDigests, plan: entry.planDigests, speak: [] }, fallbackPlan: true, planProblems: problems,
    },
  };
};

export const runTeachTalkLive = async (
  spec: TeachTalkSpec, provider: BrainProvider, effort: Effort, now: () => Date, caseCache?: Map<string, CaseCacheEntry>,
): Promise<{ checked: CheckedTalk; recorded: TeachRecordedTalk }> => {
  const entry = caseCache?.get(spec.caseId) ?? await findAndPlan(spec, provider, effort, now);
  caseCache?.set(spec.caseId, entry);
  const itemWithNote: TeachItem = entry.note ? { ...spec.item, note: entry.note } : spec.item;
  if (!entry.plan) return failedLiveResult(spec, itemWithNote, entry, provider, effort);
  const speakRec = recordingWithDigests(provider);
  const readRec = recordingWithDigests(provider);
  const transcript = await driveTalk(spec, itemWithNote, entry.note?.id ?? null, entry.plan, { speak: speakRec.provider, read: readRec.provider }, effort, now);
  return {
    checked: { transcript, checks: checkTalk(transcript) },
    recorded: {
      id: spec.id, caseId: spec.caseId, provider: provider.id, model: provider.model, effort,
      pickCalls: entry.pickCalls, planCalls: entry.planCalls, speakCalls: speakRec.calls, readCalls: readRec.calls,
      promptDigests: { pick: entry.pickDigests, plan: entry.planDigests, speak: speakRec.digests, read: readRec.digests },
    },
  };
};

const replaySteps = async (spec: TeachTalkSpec, rec: TeachRecordedTalk, now: () => Date, stale: { error?: string }) => {
  const pick = notePicker(makeBrain(replayWithDigests(rec, 'pick', rec.pickCalls, stale), rec.effort as Effort, now), spec.caseId);
  const found = await findNoteForItem({ entries: () => spec.notePool, pick }, subjectOfKind(spec.kind), { question: spec.item.question, options: spec.item.options });
  if (stale.error) return { id: spec.id, error: stale.error };
  const itemWithNote: TeachItem = found.note ? { ...spec.item, note: found.note } : spec.item;
  const planRes = await createPlan(makeBrain(replayWithDigests(rec, 'plan', rec.planCalls, stale), rec.effort as Effort, now), itemWithNote);
  if (stale.error) return { id: spec.id, error: stale.error };
  if (!planRes.ok) return applyRecordedGuards(failedPlanTalk(spec, itemWithNote, found.note?.id ?? null, planRes.problems), rec);
  const providers = { speak: replayWithDigests(rec, 'speak', rec.speakCalls, stale),
    read: replayWithDigests(rec, 'read', rec.readCalls ?? [], stale) };
  const transcript = await driveTalk(spec, itemWithNote, found.note?.id ?? null, planRes.plan, providers, rec.effort as Effort, now);
  return stale.error ? { id: spec.id, error: stale.error } : applyRecordedGuards({ transcript, checks: checkTalk(transcript) }, rec);
};

export const replayTeachTalk = async (
  spec: TeachTalkSpec, rec: TeachRecordedTalk, now: () => Date,
): Promise<CheckedTalk | { error: string; id: string }> => {
  const stale: { error?: string } = {};
  try {
    return await replaySteps(spec, rec, now, stale);
  } catch (e) {
    return { id: spec.id, error: stale.error ?? (e as Error).message };
  }
};
