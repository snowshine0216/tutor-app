// Serialized session runner combining the pure engine, look-again search (<= 4 s), and speaker guard.
import {
  startTalk, stepTalk, subjectOfKind,
  type EngineEvent, type SayReason, type TeachEffect, type TeachItem, type TeachNote, type TeachPlan, type TeachState,
} from '@tutor/shared';
import type { BrainDeps } from '../brain/call';
import { lookAgain, type LookAgainDeps } from './lookup';
import { speakTurn } from './speaker';

type TalkSessionDeps = {
  brain: BrainDeps;
  lookup: LookAgainDeps;
};

type LookupEntry = { trigger: 'miss_twice' | 'question'; query: string; note: TeachNote | null };
type TurnLine = { text: string; reason: SayReason; source: 'plan' | 'model'; usedFallback: boolean; problems: readonly string[] };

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
  lookupNote: TeachNote | undefined;
  sawLookup: boolean;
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
    lookupNote: found ?? undefined,
    sawLookup: true,
    lookups: [...acc.lookups, { trigger: eff.trigger, query: eff.query, note: found }],
  };
};

const applySay = async (
  acc: Acc,
  eff: Extract<TeachEffect, { kind: 'say' }>,
  deps: TalkSessionDeps,
): Promise<Acc> => {
  const step = acc.state.plan.steps[eff.stepIndex] ?? acc.state.plan.steps[0];
  const note = acc.sawLookup ? acc.lookupNote : acc.state.activeNote ?? undefined;
  const res = await speakTurn(deps.brain, {
    source: eff.source, planText: eff.text, item: acc.state.item, currentStep: step,
    childText: eff.childText ?? '', reason: eff.reason, language: eff.language,
    returnQuestion: eff.returnQuestion ?? step.question,
    note, isLookedUpReference: acc.sawLookup && Boolean(note),
    whyWrong: acc.state.plan.whyWrong,
    isLastStep: eff.stepIndex >= acc.state.plan.steps.length - 1,
    answerRevealed: eff.reason === 'done' || eff.reason === 'closing',
    noteState: acc.state.activeNote?.state ?? 'none',
    understandingDone: eff.stepIndex > 0,
  });
  const line: TurnLine = { text: res.text, reason: eff.reason, source: eff.source, usedFallback: res.usedFallback, problems: res.problems };
  return { ...acc, spoken: [...acc.spoken, res.text], lines: [...acc.lines, line], usedFallback: acc.usedFallback || res.usedFallback };
};

const applyEffect = (deps: TalkSessionDeps, cache: Map<string, TeachNote | null>) =>
  async (accP: Promise<Acc>, eff: TeachEffect): Promise<Acc> => {
    const acc = await accP;
    if (eff.kind === 'lookup') return applyLookup(acc, eff, deps, cache);
    if (eff.kind === 'say') return applySay(acc, eff, deps);
    return acc;
  };

const runEffects = async (
  initialState: TeachState,
  effects: readonly TeachEffect[],
  deps: TalkSessionDeps,
  cache: Map<string, TeachNote | null>,
): Promise<TurnRecord> => {
  const seed: Acc = { state: initialState, lookupNote: undefined, sawLookup: false, spoken: [], lines: [], lookups: [], usedFallback: false };
  const done = await effects.reduce(applyEffect(deps, cache), Promise.resolve(seed));
  return { state: done.state, effects, spoken: done.spoken, lines: done.lines, lookups: done.lookups, usedFallback: done.usedFallback };
};

export const createTalkSession = (item: TeachItem, plan: TeachPlan, deps: TalkSessionDeps) => {
  const started = startTalk(item, plan);
  const cache = new Map<string, TeachNote | null>();
  const holder = { state: started.state, queue: Promise.resolve() };
  const opening = runEffects(started.state, started.effects, deps, cache);

  const send = (event: EngineEvent): Promise<TurnRecord> => {
    const task = holder.queue.then(async () => {
      const out = stepTalk(holder.state, event);
      const record = await runEffects(out.state, out.effects, deps, cache);
      holder.state = record.state;
      return record;
    });
    holder.queue = task.then(() => undefined, () => undefined);
    return task;
  };

  return { opening, send, state: () => holder.state };
};
