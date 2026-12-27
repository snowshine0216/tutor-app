// Pure state machine for the teaching talk (T149, docs/SPEC-teaching-talk.md §3–§4).
// Code owns the step; the speaker only speaks. Spoken lines come from lines.ts so plan checks stay exact.
import {
  ackLine, clarifyLine, closingDontUnderstandLine, closingLine, endDontKnowLine, endLine, englishZhLine,
  HOW_QUESTION, MAX_TURNS_LINE, missTwiceLine, nextLine, silenceLine, softMissLine,
  startLine, stepHint, stepQuestion, STOP_LINE, SUSPECT_LINE, togetherAdvanceLine,
} from './lines';
import { readChildUtterance } from './parse-child';
import {
  MAX_TALK_TURNS, SILENCE_PROMPT_MS,
  type EngineEvent, type SayReason, type TalkLanguage, type TeachEffect, type TeachItem, type TeachOutput, type TeachPlan, type TeachState, type TeachStep,
} from './types';

const stepAt = (state: TeachState, index = state.stepIndex): TeachStep => {
  const step = state.plan.steps[index] ?? state.plan.steps[0];
  if (!step) throw new Error('Teach plan has no steps');
  return step;
};

const currentPrompt = (state: TeachState): string => {
  if (state.awaitingHow) return HOW_QUESTION;
  if (state.inClosing) return state.plan.closingQuestion;
  return stepQuestion(stepAt(state), state.language);
};

const say = (
  state: TeachState,
  text: string,
  reason: SayReason,
  extra: Partial<Extract<TeachEffect, { kind: 'say' }>> = {},
): TeachEffect => ({
  kind: 'say', source: 'plan', text, reason, stepIndex: state.stepIndex, language: state.language, ...extra,
});

const endWith = (reason: 'done' | 'stopped' | 'max_turns' | 'suspect', revealAnswer: boolean, state: TeachState): TeachEffect => ({
  kind: 'end', reason, revealAnswer, ...(revealAnswer && state.activeNote ? { knowledgePoint: state.activeNote.topic } : {}),
});

const finishTalk = (state: TeachState, text: string, reason: 'done' | 'stopped' | 'max_turns', revealAnswer: boolean): TeachOutput => {
  const status = reason === 'done' ? 'ended_done' : reason === 'stopped' ? 'ended_stopped' : 'ended_turns';
  const next: TeachState = { ...state, status, awaitingHow: false, inClosing: false };
  return { state: next, effects: [say(next, text, reason === 'done' ? 'done' : reason === 'stopped' ? 'stop' : 'max_turns'), endWith(reason, revealAnswer, next)] };
};

const lookupQueryFor = (state: TeachState, childText?: string): string => {
  const step = stepAt(state);
  return childText?.trim() ? childText.trim() : `${step.goal} ${step.question}`;
};

const withLookup = (state: TeachState, trigger: 'miss_twice' | 'question', query: string): { state: TeachState; effects: TeachEffect[] } =>
  query in state.lookedUpNotes ? { state, effects: [] } : { state: { ...state, pendingLookupQuery: query }, effects: [{ kind: 'lookup', trigger, query }] };

const switchToZh = (state: TeachState): TeachState => {
  if (state.item.kind !== 'english' || state.language === 'zh') return state;
  const zhSwitches = state.zhSwitches + 1;
  return { ...state, language: 'zh', zhSwitches, stayZh: zhSwitches >= 2 };
};

export const startTalk = (item: TeachItem, plan: TeachPlan): TeachOutput => {
  const activeNote = plan.noteFits && item.note && plan.noteId === item.note.id ? item.note : null;
  const language: TalkLanguage = item.kind === 'english' ? 'en' : 'zh';
  const base: TeachState = {
    item, plan, stepIndex: 0, misses: 0, unclearStreak: 0, turns: 0, language, zhSwitches: 0, stayZh: false,
    usedTogether: false, silenceCount: 0, awaitingHow: false, inClosing: false, status: item.suspect ? 'no_talk' : 'active',
    activeNote, pendingLookupQuery: null, lookedUpNotes: {},
  };
  if (item.suspect) return { state: base, effects: [say(base, SUSPECT_LINE, 'suspect'), endWith('suspect', false, base)] };
  return { state: base, effects: [say(base, startLine(item, stepAt(base, 0), language), 'start')] };
};

const advanceStep = (state: TeachState, viaTogether: boolean): TeachOutput => {
  const isLast = state.stepIndex >= state.plan.steps.length - 1;
  const usedTogether = state.usedTogether || viaTogether;
  if (isLast) {
    const next: TeachState = { ...state, misses: 0, unclearStreak: 0, silenceCount: 0, inClosing: true, usedTogether };
    const text = viaTogether
      ? togetherAdvanceLine(stepAt(state), null, state.plan.closingQuestion, next.language)
      : closingLine(state.item, state.plan.closingQuestion, usedTogether, next.language);
    return { state: next, effects: [say(next, text, 'closing')] };
  }
  const nextIndex = state.stepIndex + 1;
  const nextLang: TalkLanguage = state.item.kind === 'english' ? (state.stayZh ? 'zh' : 'en') : state.language;
  const next: TeachState = { ...state, stepIndex: nextIndex, misses: 0, unclearStreak: 0, silenceCount: 0, language: nextLang, usedTogether };
  const text = viaTogether
    ? togetherAdvanceLine(stepAt(state), stepAt(next, nextIndex), state.plan.closingQuestion, nextLang)
    : nextLine(stepAt(next, nextIndex), nextLang);
  return { state: next, effects: [say(next, text, viaTogether ? 'together' : 'next')] };
};

const missEffects = (state: TeachState, step: TeachStep, childText: string, soft: boolean): TeachOutput => {
  if (state.misses >= 3) return advanceStep(state, true);
  if (state.misses === 2) {
    const switched = switchToZh(state);
    const look = withLookup(switched, 'miss_twice', lookupQueryFor(switched));
    const text = missTwiceLine(switched.item, step, switched.language);
    return { state: look.state, effects: [...look.effects, say(look.state, text, 'miss_twice', { source: 'model', childText, returnQuestion: stepHint(step, switched.language) })] };
  }
  if (soft) return { state, effects: [say(state, softMissLine(step, state.language), 'unknown', { returnQuestion: stepQuestion(step, state.language) })] };
  const hint = stepHint(step, state.language);
  return { state, effects: [say(state, hint, 'wrong', { source: 'model', childText, returnQuestion: hint })] };
};

const handleMiss = (state: TeachState, childText: string, soft: boolean): TeachOutput => {
  const base: TeachState = { ...state, misses: state.misses + 1, unclearStreak: 0, silenceCount: 0 };
  return missEffects(base, stepAt(state), childText, soft);
};

const handleQuestion = (state: TeachState, text: string): TeachOutput => {
  const base = switchToZh(state);
  const ret = currentPrompt(base);
  const look = withLookup(base, 'question', lookupQueryFor(base, text));
  return { state: look.state, effects: [...look.effects, say(look.state, ret, 'question', { source: 'model', childText: text, returnQuestion: ret })] };
};

const handleDontUnderstand = (state: TeachState): TeachOutput => {
  if (state.awaitingHow || state.inClosing) {
    const prompt = currentPrompt(state);
    return { state, effects: [say(state, closingDontUnderstandLine(prompt, state.language), 'english_zh', { returnQuestion: prompt })] };
  }
  if (state.item.kind === 'english' && state.language === 'en') {
    const next = switchToZh(state);
    const q = englishZhLine(stepAt(next));
    return { state: next, effects: [say(next, q, 'english_zh', { returnQuestion: q })] };
  }
  return handleMiss(state, '不懂', true);
};

const handleClosingReply = (state: TeachState, parsedKind: string, text: string): TeachOutput => {
  if (parsedKind === 'question') return handleQuestion(state, text);
  if (parsedKind === 'dont_understand') return handleDontUnderstand(state);
  if (parsedKind === 'dont_know') return finishTalk(state, endDontKnowLine(state.item, stepAt(state, 0), state.language), 'done', true);
  return finishTalk(state, endLine(state.item, state.activeNote?.topic, state.language), 'done', true);
};

const handleStepPrompt = (state: TeachState, kind: 'ack_only' | 'off_topic' | 'clarify', text: string): TeachOutput => {
  if (kind === 'clarify' && state.unclearStreak >= 1) return handleMiss(state, text, true);
  const next: TeachState = { ...state, unclearStreak: kind === 'clarify' ? state.unclearStreak + 1 : 0 };
  const q = currentPrompt(next);
  if (kind === 'off_topic') return { state: next, effects: [say(next, q, 'off_topic', { source: 'model', childText: text, returnQuestion: q })] };
  const line = kind === 'ack_only' ? ackLine(q, next.language) : clarifyLine(q, next.language);
  return { state: next, effects: [say(next, line, kind, { returnQuestion: q })] };
};

const handleChild = (state: TeachState, rawText: string): TeachOutput => {
  const base: TeachState = { ...state, silenceCount: 0 };
  const parsed = readChildUtterance(rawText, stepAt(state), state.item);
  if (parsed.kind === 'stop') return finishTalk(base, STOP_LINE, 'stopped', false);
  if (parsed.kind === 'wait') return { state: base, effects: [{ kind: 'wait' }] };
  if (parsed.kind === 'repeat') return repeatPrompt(base);
  if (state.awaitingHow || state.inClosing) return handleClosingReply(base, parsed.kind, rawText);
  if (parsed.kind === 'dont_understand') return handleDontUnderstand(base);
  if (parsed.kind === 'dont_know') return handleMiss(base, rawText, true);
  if (parsed.kind === 'question') return handleQuestion(base, parsed.text);
  if (parsed.kind === 'ack_only' || parsed.kind === 'off_topic' || parsed.kind === 'unclear') {
    return handleStepPrompt(base, parsed.kind === 'unclear' ? 'clarify' : parsed.kind, rawText);
  }
  if (parsed.kind !== 'answer') return { state: base, effects: [{ kind: 'wait' }] };
  const clean: TeachState = { ...base, unclearStreak: 0 };
  if (parsed.match === 'step') return advanceStep(clean, false);
  if (parsed.match === 'early_final') return { state: { ...clean, awaitingHow: true }, effects: [say({ ...clean, awaitingHow: true }, HOW_QUESTION, 'early_right')] };
  return handleMiss(clean, rawText, false);
};

const handleSilence = (state: TeachState, elapsedMs: number): TeachOutput => {
  if (elapsedMs < SILENCE_PROMPT_MS || state.silenceCount >= 1) return { state, effects: [{ kind: 'wait' }] };
  const turns = state.turns + 1;
  const counted: TeachState = { ...state, turns, silenceCount: 1 };
  if (turns >= MAX_TALK_TURNS) return finishTalk(counted, MAX_TURNS_LINE, 'max_turns', false);
  const prompt = currentPrompt(counted);
  return { state: counted, effects: [say(counted, silenceLine(prompt, counted.language), 'silence', { returnQuestion: prompt })] };
};

const handleLookupResult = (state: TeachState, query: string, note: TeachState['activeNote']): TeachOutput => {
  if (state.pendingLookupQuery !== query) return { state, effects: [] };
  return { state: { ...state, pendingLookupQuery: null, lookedUpNotes: { ...state.lookedUpNotes, [query]: note } }, effects: [] };
};

const repeatPrompt = (state: TeachState): TeachOutput => {
  const prompt = currentPrompt(state);
  return { state, effects: [say(state, prompt, 'repeat', { returnQuestion: prompt })] };
};

export const stepTalk = (state: TeachState, event: EngineEvent): TeachOutput => {
  if (state.status !== 'active') return { state, effects: [] };
  if (event.type === 'note_looked_up') return handleLookupResult(state, event.query, event.note);
  if (event.type === 'stop') return finishTalk(state, STOP_LINE, 'stopped', false);
  if (event.type === 'silence') return handleSilence(state, event.elapsedMs);
  const turns = state.turns + 1;
  const counted: TeachState = { ...state, turns };
  if (turns >= MAX_TALK_TURNS) return finishTalk(counted, MAX_TURNS_LINE, 'max_turns', false);
  if (event.type === 'repeat') return repeatPrompt(counted);
  if (event.type === 'dont_understand') return handleDontUnderstand(counted);
  return handleChild(counted, event.text);
};
