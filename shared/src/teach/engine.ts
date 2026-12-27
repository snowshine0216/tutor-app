// Pure state machine for the teaching talk (T149, docs/SPEC-teaching-talk.md §3–§4).
// Code owns the step; the speaker only speaks. Spoken lines come from lines.ts so plan checks stay exact.
import {
  ackLine, clarifyLine, focusedReplyLine, closingDontUnderstandLine, endDontKnowLine, endLine, englishZhLine,
  HOW_QUESTION, MAX_TURNS_LINE, missTwiceLine, nextLine, revealLine, silenceLine, softMissLine,
  startLine, stepHint, STOP_LINE, SUSPECT_LINE,
} from './lines';
import { advanceStep, closingPromptAgain, currentPrompt, endWith, finishTalk, markNote, say, stepAt, switchToZh } from './engine-state';
import { immediateChildAction } from './child-language';
import { readChildUtterance } from './parse-child';
import {
  MAX_TALK_TURNS, SILENCE_PROMPT_MS,
  type EngineEvent, type TalkLanguage, type TeachEffect, type TeachItem, type TeachOutput, type TeachPlan, type TeachState, type TeachStep,
} from './types';

const lookupQueryFor = (state: TeachState, childText?: string): string => {
  const step = stepAt(state);
  return childText?.trim() ? childText.trim() : `${step.goal} ${step.question}`;
};

const withLookup = (state: TeachState, trigger: 'miss_twice' | 'question', query: string): { state: TeachState; effects: TeachEffect[] } =>
  Object.hasOwn(state.lookedUpNotes, query) ? { state, effects: [] } : { state: { ...state, pendingLookupQuery: query }, effects: [{ kind: 'lookup', trigger, query }] };

export const startTalk = (item: TeachItem, plan: TeachPlan): TeachOutput => {
  const activeNote = plan.noteFits && item.note && plan.noteId === item.note.id ? item.note : null;
  const language: TalkLanguage = item.kind === 'english' ? 'en' : 'zh';
  const base: TeachState = {
    item, plan, stepIndex: 0, misses: 0, unclearStreak: 0, turns: 0, language, zhSwitches: 0, stayZh: false,
    usedTogether: false, silenceCount: 0, awaitingHow: false, inClosing: false, closingPrompted: false, awaitingHint: false, noteNamed: false, status: item.suspect ? 'no_talk' : 'active',
    activeNote, pendingLookupQuery: null, lookedUpNotes: {},
  };
  if (item.suspect) return { state: base, effects: [say(base, SUSPECT_LINE, 'suspect'), endWith('suspect', false, base)] };
  const text = startLine(item, stepAt(base, 0), language);
  const started = markNote(base, text);
  return { state: started, effects: [say(started, text, 'start')] };
};

const missEffects = (state: TeachState, step: TeachStep, childText: string, soft: boolean): TeachOutput => {
  if (state.misses >= 3) return advanceStep(state, true);
  if (state.misses === 2) {
    const switched = switchToZh(state);
    const lookupQuery = lookupQueryFor(switched);
    const look = withLookup(switched, 'miss_twice', lookupQuery);
    const text = missTwiceLine(switched.item, step, switched.language);
    return { state: look.state, effects: [...look.effects, say(look.state, text, 'miss_twice', { source: 'model', childText, lookupQuery, returnQuestion: stepHint(step, switched.language) })] };
  }
  if (soft) return { state, effects: [say(state, softMissLine(step, state.language), 'unknown', { returnQuestion: stepHint(step, state.language) })] };
  const hint = stepHint(step, state.language);
  return { state, effects: [say(state, hint, 'wrong', { source: 'model', childText, returnQuestion: hint })] };
};

const handleMiss = (state: TeachState, childText: string, soft: boolean): TeachOutput => {
  const base: TeachState = { ...state, misses: state.misses + 1, unclearStreak: 0, silenceCount: 0, awaitingHint: Boolean(stepAt(state).hintCheck) };
  return missEffects(base, stepAt(state), childText, soft);
};

const handleQuestion = (state: TeachState, text: string): TeachOutput => {
  const base = switchToZh(state);
  const ret = currentPrompt(base);
  const lookupQuery = lookupQueryFor(base, text);
  const look = withLookup(base, 'question', lookupQuery);
  return { state: look.state, effects: [...look.effects, say(look.state, ret, 'question', { source: 'model', childText: text, lookupQuery, returnQuestion: ret })] };
};

const handleDontUnderstand = (state: TeachState): TeachOutput => {
  if (state.awaitingHow || state.inClosing) {
    const prompt = currentPrompt(state);
    return { state, effects: [say(state, closingDontUnderstandLine(prompt, state.language), 'english_zh', { returnQuestion: prompt })] };
  }
  if (state.item.kind === 'english' && state.language === 'en') {
    const next = switchToZh(state);
    const q = next.awaitingHint ? currentPrompt(next) : englishZhLine(stepAt(next));
    return { state: next, effects: [say(next, q, 'english_zh', { returnQuestion: q })] };
  }
  const next = { ...state, awaitingHint: Boolean(stepAt(state).hintCheck), unclearStreak: 0 };
  return { state: next, effects: [say(next, softMissLine(stepAt(next), next.language), 'english_zh')] };
};

const handleClosingReply = (state: TeachState, parsedKind: string, text: string): TeachOutput => {
  if (parsedKind === 'question') return handleQuestion(state, text);
  if (parsedKind === 'dont_understand') return handleDontUnderstand(state);
  if (parsedKind === 'dont_know') return finishTalk(state, endDontKnowLine(state.item, stepAt(state, 0), state.language), 'done', true);
  if ((parsedKind === 'ack_only' || parsedKind === 'off_topic') && !state.closingPrompted) return closingPromptAgain(state, parsedKind, text);
  return finishTalk(state, endLine(state.item, state.noteNamed ? state.activeNote?.topic : undefined, state.language), 'done', true);
};

const handleStepPrompt = (state: TeachState, kind: 'ack_only' | 'off_topic' | 'clarify', text: string): TeachOutput => {
  if (kind === 'clarify' && state.unclearStreak >= 1) {
    const next = { ...state, awaitingHint: false, unclearStreak: 0 };
    const line = focusedReplyLine(stepAt(next), next.item, next.language, next.stepIndex === next.plan.steps.length - 1);
    return { state: next, effects: [say(next, line, 'clarify')] };
  }
  const next: TeachState = { ...state, unclearStreak: kind === 'clarify' ? state.unclearStreak + 1 : 0 };
  const q = currentPrompt(next);
  if (kind === 'off_topic') return { state: next, effects: [say(next, q, 'off_topic', { source: 'model', childText: text, returnQuestion: q })] };
  const line = kind === 'ack_only' ? ackLine(q, next.language) : clarifyLine(q, next.language);
  return { state: next, effects: [say(next, line, kind, { returnQuestion: q })] };
};

const childStep = (state: TeachState): TeachStep => {
  const step = stepAt(state);
  if (!state.awaitingHint || !step.hintCheck) return step;
  return { ...step, question: step.hint, questionZh: step.hintZh, check: step.hintCheck };
};

const handleHintRight = (state: TeachState): TeachOutput => {
  const next = { ...state, awaitingHint: false };
  return { state: next, effects: [say(next, nextLine(stepAt(next), next.language), 'hint_right')] };
};

const handleAnswer = (state: TeachState, match: 'step' | 'hint' | 'early_final' | 'wrong', text: string): TeachOutput => {
  const clean = { ...state, unclearStreak: 0 };
  if (match === 'step') return advanceStep(clean, false);
  if (match === 'hint') return handleHintRight(clean);
  if (match === 'wrong') return handleMiss(clean, text, false);
  const next = { ...clean, awaitingHow: true };
  return { state: next, effects: [say(next, HOW_QUESTION, 'early_right')] };
};

const readReply = (state: TeachState, raw: string) => {
  const main = readChildUtterance(raw, stepAt(state), state.item);
  if (!state.awaitingHint || (main.kind === 'answer' && main.match !== 'wrong')) return main;
  const hint = readChildUtterance(raw, childStep(state), state.item);
  if (hint.kind === 'answer') return hint.match === 'step' ? { ...hint, match: 'hint' as const } : hint;
  return main.kind === 'answer' ? main : hint;
};

const handleChild = (state: TeachState, rawText: string): TeachOutput => {
  const parsed = readReply(state, rawText);
  const base = { ...state, silenceCount: 0, unclearStreak: parsed.kind === 'unclear' ? state.unclearStreak : 0 };
  switch (parsed.kind) {
    case 'stop': return finishTalk(base, STOP_LINE, 'stopped', false);
    case 'wait': return { state: base, effects: [{ kind: 'wait' }] };
    case 'repeat': return repeatPrompt(base);
    default: return handleChildReply(base, parsed, rawText);
  }
};

const handleChildReply = (state: TeachState, parsed: ReturnType<typeof readReply>, text: string): TeachOutput => {
  if (state.awaitingHow || state.inClosing) return handleClosingReply(state, parsed.kind, text);
  switch (parsed.kind) {
    case 'dont_understand': return handleDontUnderstand(state);
    case 'dont_know': return handleMiss(state, text, true);
    case 'question': return handleQuestion(state, parsed.text);
    case 'answer': return handleAnswer(state, parsed.match, text);
    case 'ack_only': case 'off_topic': return handleStepPrompt(state, parsed.kind, text);
    default: return handleStepPrompt(state, 'clarify', text);
  }
};

const handleSilence = (state: TeachState, elapsedMs: number): TeachOutput => {
  if (elapsedMs < SILENCE_PROMPT_MS || state.silenceCount >= 1) return { state, effects: [{ kind: 'wait' }] };
  const turns = state.turns + 1;
  const isStep = !state.inClosing && !state.awaitingHow;
  const misses = state.misses + Number(isStep);
  const counted: TeachState = { ...state, turns, silenceCount: 1, misses, unclearStreak: 0 };
  if (turns >= MAX_TALK_TURNS) return finishTalk(counted, MAX_TURNS_LINE, 'max_turns', false);
  if (isStep && misses >= 2) {
    const base = { ...counted, awaitingHint: Boolean(stepAt(counted).hintCheck) };
    return missEffects(base, stepAt(base), '', true);
  }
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

export const immediateTalkAction = (event: EngineEvent) => {
  if (event.type === 'stop' || event.type === 'reveal_answer') return event.type;
  return event.type === 'child' ? immediateChildAction(event.text) : null;
};

export const stepTalk = (state: TeachState, event: EngineEvent): TeachOutput => {
  const action = immediateTalkAction(event);
  if (action === 'reveal_answer' && ['active', 'ended_stopped', 'ended_turns'].includes(state.status)) {
    return finishTalk(state, revealLine(state.item, state.language), 'revealed', true);
  }
  if (state.status !== 'active') return { state, effects: [] };
  if (event.type === 'note_looked_up') return handleLookupResult(state, event.query, event.note);
  if (action === 'stop') return finishTalk(state, STOP_LINE, 'stopped', false);
  if (event.type === 'silence') return handleSilence(state, event.elapsedMs);
  const turns = state.turns + 1;
  const counted: TeachState = { ...state, turns };
  if (turns >= MAX_TALK_TURNS) return finishTalk(counted, MAX_TURNS_LINE, 'max_turns', false);
  if (event.type === 'repeat') return repeatPrompt({ ...counted, unclearStreak: 0 });
  if (event.type === 'dont_understand') return handleDontUnderstand(counted);
  return event.type === 'child' ? handleChild(counted, event.text) : { state, effects: [] };
};
