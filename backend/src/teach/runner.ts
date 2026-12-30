// Serialized session runner combining the pure engine, look-again search (<= 4 s), and speaker guard.
import {
  immediateTalkAction, startTalk, stepTalk, subjectOfKind, unclearReplyQuestion,
  type EngineEvent, type SayReason, type TeachEffect, type TeachItem, type TeachNote, type TeachPlan, type TeachState,
} from '@tutor/shared';
import type { BrainDeps } from '../brain/call';
import { lookAgain, type LookAgainDeps } from './lookup';
import { SPEAK_LIMIT_MS, untilAbort } from './abort';
import { speakTurn, type ModelSpeech } from './speaker';
import { readAnswer } from './reader';

type TalkSessionDeps = {
  brain: BrainDeps;
  lookup: LookAgainDeps;
  reader?: BrainDeps;
  sessionRef?: string;
};

type LookupEntry = { trigger: 'miss_twice' | 'question'; query: string; note: TeachNote | null };
type TurnLine = { text: string; reason: SayReason; source: 'plan' | 'model'; usedFallback: boolean; problems: readonly string[]; modelSpeech?: ModelSpeech; language: TeachState['language'] };

type TurnRecord = {
  state: TeachState;
  effects: readonly TeachEffect[];
  spoken: readonly string[];
  lines: readonly TurnLine[];
  lookups: readonly LookupEntry[];
  usedFallback: boolean;
};

type Acc = {
  state: TeachState;
  spoken: readonly string[];
  lines: readonly TurnLine[];
  lookups: readonly LookupEntry[];
  usedFallback: boolean;
};

const applyLookup = async (
  acc: Acc,
  eff: Extract<TeachEffect, { kind: 'lookup' }>,
  deps: TalkSessionDeps,
  cache: Map<string, TeachNote | null>,
): Promise<Acc> => {
  const found = await lookAgain(deps.lookup, subjectOfKind(acc.state.item.kind), eff.query, cache);
  const fed = stepTalk(acc.state, { type: 'note_looked_up', query: eff.query, note: found });
  return {
    ...acc,
    state: fed.state,
    lookups: [...acc.lookups, { trigger: eff.trigger, query: eff.query, note: found }],
  };
};

type SayEffect = Extract<TeachEffect, { kind: 'say' }>;

const speakInput = (state: TeachState, eff: SayEffect, signal?: AbortSignal): Parameters<typeof speakTurn>[1] => {
  const step = state.plan.steps[eff.stepIndex] ?? state.plan.steps[0];
  const lookedUp = eff.lookupQuery !== undefined && Object.hasOwn(state.lookedUpNotes, eff.lookupQuery);
  const note = lookedUp ? state.lookedUpNotes[eff.lookupQuery!] : state.activeNote;
  return {
    source: eff.source, planText: eff.text, item: state.item, currentStep: step,
    childText: eff.childText ?? '', reason: eff.reason, language: eff.language,
    returnQuestion: eff.returnQuestion ?? step.question,
    note: note ?? undefined, isLookedUpReference: lookedUp && Boolean(note),
    noteState: state.activeNote?.state ?? 'none',
    understandingDone: eff.stepIndex > 0,
    signal,
  };
};

const applySay = async (acc: Acc, eff: SayEffect, deps: TalkSessionDeps, timeLeftMs: number, signal?: AbortSignal): Promise<Acc> => {
  const res = await speakTurn(deps.brain, {
    ...speakInput(acc.state, eff, signal), timeLeftMs,
    ...(deps.sessionRef ? { sessionRef: deps.sessionRef } : {}),
  });
  const line: TurnLine = { text: res.text, reason: eff.reason, source: eff.source, usedFallback: res.usedFallback, problems: res.problems, modelSpeech: res.modelSpeech, language: eff.language };
  return { ...acc, spoken: [...acc.spoken, res.text], lines: [...acc.lines, line], usedFallback: acc.usedFallback || res.usedFallback };
};

const applyEffect = (deps: TalkSessionDeps, cache: Map<string, TeachNote | null>, deadline: number, signal?: AbortSignal) =>
  async (accP: Promise<Acc>, eff: TeachEffect): Promise<Acc> => {
    const acc = await accP;
    if (signal?.aborted) return acc;
    if (eff.kind === 'lookup') return applyLookup(acc, eff, deps, cache);
    if (eff.kind === 'say') return applySay(acc, eff, deps, deadline - Date.now(), signal);
    return acc;
  };

const runEffects = async (
  initialState: TeachState,
  effects: readonly TeachEffect[],
  deps: TalkSessionDeps,
  cache: Map<string, TeachNote | null>,
  signal?: AbortSignal,
): Promise<TurnRecord> => {
  const seed: Acc = { state: initialState, spoken: [], lines: [], lookups: [], usedFallback: false };
  const done = await effects.reduce(applyEffect(deps, cache, Date.now() + SPEAK_LIMIT_MS, signal), Promise.resolve(seed));
  return { state: done.state, effects, spoken: done.spoken, lines: done.lines, lookups: done.lookups, usedFallback: done.usedFallback };
};

const emptyTurn = (state: TeachState): TurnRecord =>
  ({ state, effects: [], spoken: [], lines: [], lookups: [], usedFallback: false });

type SessionState = { state: TeachState; queue: Promise<void> };

const queueTurn = (holder: SessionState, event: EngineEvent, run: (state: TeachState, event: EngineEvent) => Promise<TurnRecord>, signal: AbortSignal) => {
  const task = holder.queue.then(async () => {
    if (signal.aborted) return emptyTurn(holder.state);
    const record = await untilAbort<TurnRecord | null>(run(holder.state, event), signal, null);
    if (!record || signal.aborted) return emptyTurn(holder.state);
    holder.state = record.state;
    return record;
  });
  holder.queue = task.then(() => undefined, () => undefined);
  return task;
};

const runTurn = (deps: TalkSessionDeps, cache: Map<string, TeachNote | null>, signal: AbortSignal) =>
  async (state: TeachState, event: EngineEvent) => {
    const question = event.type === 'child' ? unclearReplyQuestion(state, event.text) : null;
    const trace = deps.sessionRef ? { ref: deps.sessionRef, worksheetId: state.item.id } : undefined;
    const said = question && event.type === 'child' ? await readAnswer(deps.reader ?? deps.brain, question, event.text, signal, trace) : null;
    if (signal.aborted) return emptyTurn(state);
    const out = stepTalk(state, event, said);
    return runEffects(out.state, out.effects, deps, cache, signal);
  };

export const createTalkSession = (item: TeachItem, plan: TeachPlan, deps: TalkSessionDeps) => {
  const started = startTalk(item, plan, deps.brain.profile?.pack.numberRule);
  const cache = new Map<string, TeachNote | null>();
  const holder = { state: started.state, queue: Promise.resolve() };
  const controller = new AbortController();
  const opening = runEffects(started.state, started.effects, deps, cache);
  const run = runTurn(deps, cache, controller.signal);

  const send = (event: EngineEvent): Promise<TurnRecord> => {
    if (!immediateTalkAction(event, holder.state)) return queueTurn(holder, event, run, controller.signal);
    const terminal = stepTalk(holder.state, event);
    holder.state = terminal.state;
    if (holder.state.status !== 'active') controller.abort();
    return runEffects(terminal.state, terminal.effects, deps, cache);
  };

  return { opening, send, state: () => holder.state };
};
