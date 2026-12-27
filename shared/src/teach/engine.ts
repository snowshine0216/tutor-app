// Pure state machine for the teaching talk (T149, docs/SPEC-teaching-talk.md §3–§4).
// Code owns the step; the speaker only speaks. Spoken lines come from lines.ts so plan checks stay exact.
import { GRADE_1 } from '../grades';
import { checkClues } from './clues';
import { clueTurn, offTopicTurn, wrongTurn } from './turn-statements';
import { numberReply } from './numbers';
import { readReply, recoverReply } from './reply-reading';
import {
  ackLine, clarifyLine, focusedReplyLine, closingDontUnderstandLine, endDontKnowLine, endLine, englishZhLine,
  howQuestion, MAX_TURNS_LINE, nextLine, revealLine, silenceLine, softMissLine,
  startLine, stepHint, STOP_LINE, SUSPECT_LINE,
} from './lines';
import { advanceStep, closingPromptAgain, currentPrompt, endWith, finishTalk, markNote, say, stepAt, switchToZh } from './engine-state';
import { immediateChildAction } from './child-language';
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

export const startTalk = (item: TeachItem, plan: TeachPlan, numberRule = GRADE_1.numberRule): TeachOutput => {
  const activeNote = plan.noteFits && item.note && plan.noteId === item.note.id ? item.note : null;
  const language: TalkLanguage = item.kind === 'english' ? 'en' : 'zh';
  const base: TeachState = {
    item, plan: checkClues(plan, item).plan, numberRule, stepIndex: 0, misses: 0, unclearStreak: 0, turns: 0, language, zhSwitches: 0, stayZh: false,
    usedTogether: false, silenceCount: 0, awaitingHow: false, inClosing: false, closingPrompted: false, awaitingHint: false, noteNamed: false, confused: 0, status: item.suspect ? 'no_talk' : 'active',
    activeNote, pendingLookupQuery: null, lookedUpNotes: {},
  };
  if (item.suspect) return { state: base, effects: [say(base, SUSPECT_LINE, 'suspect'), endWith('suspect', false, base)] };
  const text = startLine(item, stepAt(base, 0), language);
  const started = markNote(base, text);
  return { state: started, effects: [say(started, text, 'start')] };
};

const secondMiss = (state: TeachState, step: TeachStep, childText: string): TeachOutput => {
  const switched = switchToZh(state);
  const lookupQuery = lookupQueryFor(switched);
  const look = withLookup(switched, 'miss_twice', lookupQuery);
  const returnQuestion = stepHint(step, switched.language);
  const text = clueTurn(switched.item, step, returnQuestion, switched.language);
  return { state: look.state, effects: [...look.effects, say(look.state, text, 'miss_twice', { source: 'model', childText, lookupQuery, returnQuestion })] };
};

const missEffects = (state: TeachState, step: TeachStep, childText: string, value: string | null): TeachOutput => {
  if (state.misses >= 3) return advanceStep(state, true);
  if (state.misses === 2) return secondMiss(state, step, childText);
  const hint = stepHint(step, state.language);
  const text = value === null ? softMissLine(step, state.language) :
    wrongTurn(state.item, step, numberReply(value), state.language, state.numberRule);
  return { state, effects: [say(state, text, value === null ? 'unknown' : 'wrong', { returnQuestion: hint })] };
};

const handleMiss = (state: TeachState, childText: string, value: string | null): TeachOutput => {
  const step = stepAt(state);
  const checked = state.awaitingHint ? step.hintCheck ?? step.check : step.check;
  const base: TeachState = { ...state, misses: state.misses + 1, unclearStreak: 0, silenceCount: 0, awaitingHint: Boolean(step.hintCheck) };
  return missEffects(base, { ...step, check: checked }, childText, value);
};

const handleQuestion = (state: TeachState, text: string): TeachOutput => {
  const base = switchToZh(state);
  const ret = currentPrompt(base);
  const lookupQuery = lookupQueryFor(base, text);
  const look = withLookup(base, 'question', lookupQuery);
  return { state: look.state, effects: [...look.effects, say(look.state, clueTurn(base.item, stepAt(base), ret, base.language), 'question', { source: 'model', childText: text, lookupQuery, returnQuestion: ret })] };
};

const handleDontUnderstand = (state: TeachState): TeachOutput => {
  if (state.awaitingHow || state.inClosing) {
    const prompt = currentPrompt(state);
    return { state, effects: [say(state, closingDontUnderstandLine(prompt, state.language), 'english_zh', { returnQuestion: prompt })] };
  }
  if (state.confused >= 1) return handleMiss({ ...state, confused: state.confused + 1 }, '不懂', null);
  if (state.item.kind === 'english' && state.language === 'en') {
    const next = { ...switchToZh(state), confused: 1 };
    const q = next.awaitingHint ? currentPrompt(next) : englishZhLine(stepAt(next));
    return { state: next, effects: [say(next, q, 'english_zh', { returnQuestion: q })] };
  }
  const next = { ...state, confused: 1, awaitingHint: Boolean(stepAt(state).hintCheck), unclearStreak: 0 };
  return { state: next, effects: [say(next, softMissLine(stepAt(next), next.language), 'english_zh')] };
};

const handleClosingReply = (state: TeachState, parsedKind: string, text: string): TeachOutput => {
  if (parsedKind === 'question') return handleQuestion(state, text);
  if (parsedKind === 'dont_understand') return handleDontUnderstand(state);
  if (parsedKind === 'dont_know') return finishTalk(state, endDontKnowLine(state.item, stepAt(state, 0), state.language), 'done', true);
  if ((parsedKind === 'ack_only' || parsedKind === 'off_topic') && !state.closingPrompted) return closingPromptAgain(state, parsedKind);
  return finishTalk(state, endLine(state.item, state.noteNamed ? state.activeNote?.topic : undefined, state.language), 'done', true);
};

const handleStepPrompt = (state: TeachState, kind: 'ack_only' | 'off_topic' | 'clarify'): TeachOutput => {
  if (kind === 'clarify' && state.unclearStreak >= 1) {
    const next = { ...state, awaitingHint: false, unclearStreak: 0 };
    const line = focusedReplyLine(stepAt(next), next.item, next.language);
    return { state: next, effects: [say(next, line, 'clarify')] };
  }
  const next: TeachState = { ...state, unclearStreak: kind === 'clarify' ? state.unclearStreak + 1 : 0 };
  const q = currentPrompt(next);
  if (kind === 'off_topic') {
    const redirect = offTopicTurn(next.turns, next.lastOffTopic, q, next.language);
    return { state: { ...next, lastOffTopic: redirect.index }, effects: [say(next, redirect.text, 'off_topic', { returnQuestion: q })] };
  }
  const line = kind === 'ack_only' ? ackLine(q, next.language) : clarifyLine(q, next.language);
  return { state: next, effects: [say(next, line, kind, { returnQuestion: q })] };
};

const handleHintRight = (state: TeachState): TeachOutput => {
  const next = { ...state, awaitingHint: false };
  return { state: next, effects: [say(next, nextLine(stepAt(next), next.language), 'hint_right')] };
};

const handleAnswer = (state: TeachState, match: 'step' | 'hint' | 'early_final' | 'wrong', text: string, value: string): TeachOutput => {
  const clean = { ...state, unclearStreak: 0 };
  if (match === 'step') return advanceStep(clean, false);
  if (match === 'hint') return handleHintRight(clean);
  if (match === 'wrong') return handleMiss(clean, text, value);
  const next = { ...clean, awaitingHow: true };
  return { state: next, effects: [say(next, howQuestion(next.language), 'early_right')] };
};

const handleChild = (state: TeachState, rawText: string, said?: string | null): TeachOutput => {
  const parsed = recoverReply(state, rawText, said) ?? readReply(state, rawText);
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
    case 'dont_know': return handleMiss(state, text, null);
    case 'question': return handleQuestion(state, parsed.text);
    case 'answer': return handleAnswer(state, parsed.match, text, parsed.value);
    case 'ack_only': case 'off_topic': return handleStepPrompt(state, parsed.kind);
    default: return handleStepPrompt(state, 'clarify');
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
    return missEffects(base, stepAt(base), '', null);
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

export const stepTalk = (state: TeachState, event: EngineEvent, said?: string | null): TeachOutput => {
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
  return event.type === 'child' ? handleChild(counted, event.text, said) : { state, effects: [] };
};
