// Pure types for the teaching talk (T149, docs/SPEC-teaching-talk.md).
import type { NumberRule } from '../grades';
import type { Check, Cmp, Subject } from '../types';

export type TeachKind = 'math_zh' | 'math_en' | 'english' | 'chinese';
export type NoteState = 'learned' | 'review' | 'unknown';
export type TalkLanguage = 'zh' | 'en';
type TalkStatus = 'active' | 'ended_done' | 'ended_stopped' | 'ended_turns' | 'ended_revealed' | 'no_talk';

export type TeachNote = {
  id: number;
  topic: string;
  state: NoteState;
  note: string;
  pitfalls?: string;
};

export type TeachItem = {
  id: string;
  kind: TeachKind;
  question: string;
  studentAnswer: string;
  correctAnswer: string;
  acceptedAnswers?: readonly string[];
  options?: readonly string[];
  check?: Check;
  suspect?: boolean;
  note?: TeachNote;
};

export type StepCheck =
  | { kind: 'calc'; expr: string; expected: number | Cmp }
  | { kind: 'accepted'; accepted: readonly string[]; wrong?: readonly string[] };

export type TeachStep = {
  goal: string;
  question: string;
  check: StepCheck;
  hint: string;
  clue?: string;
  clueZh?: string;
  hintCheck?: StepCheck;
  together: string;
  questionZh?: string;
  hintZh?: string;
  togetherZh?: string;
};

export type TeachPlan = {
  noteFits: boolean;
  noteId: number | null;
  steps: readonly TeachStep[];
  closingQuestion: string;
};

export type EngineEvent =
  | { type: 'child'; text: string }
  | { type: 'silence'; elapsedMs: number }
  | { type: 'stop' }
  | { type: 'reveal_answer'; via: 'tap' }
  | { type: 'repeat' }
  | { type: 'dont_understand' }
  | { type: 'note_looked_up'; note: TeachNote | null; query: string };

export type SayReason =
  | 'start' | 'next' | 'wrong' | 'miss_twice' | 'together' | 'unknown' | 'ack_only'
  | 'question' | 'off_topic' | 'early_right' | 'early_wrong' | 'english_zh'
  | 'silence' | 'repeat' | 'closing' | 'done' | 'stop' | 'max_turns' | 'suspect' | 'clarify' | 'hint_right' | 'revealed';

export type TeachEffect =
  | { kind: 'lookup'; trigger: 'miss_twice' | 'question'; query: string }
  | { kind: 'say'; source: 'plan' | 'model'; text: string; reason: SayReason; stepIndex: number; returnQuestion?: string; childText?: string; lookupQuery?: string; language: TalkLanguage }
  | { kind: 'wait' }
  | { kind: 'end'; reason: 'done' | 'stopped' | 'max_turns' | 'suspect' | 'revealed'; revealAnswer: boolean; knowledgePoint?: string };

export type TeachState = {
  item: TeachItem;
  plan: TeachPlan;
  stepIndex: number;
  misses: number;
  unclearStreak: number;
  turns: number;
  numberRule: NumberRule;
  lastOffTopic?: number;
  language: TalkLanguage;
  zhSwitches: number;
  stayZh: boolean;
  usedTogether: boolean;
  silenceCount: number;
  awaitingHow: boolean;
  inClosing: boolean;
  closingPrompted: boolean;
  awaitingHint: boolean;
  answerAsked: boolean;
  noteNamed: boolean;
  confused: number;
  status: TalkStatus;
  activeNote: TeachNote | null;
  pendingLookupQuery: string | null;
  lookedUpNotes: Readonly<Record<string, TeachNote | null>>;
};

export type TeachOutput = { state: TeachState; effects: readonly TeachEffect[] };

export const subjectOfKind = (kind: TeachKind): Subject =>
  kind === 'english' ? 'english' : kind === 'chinese' ? 'chinese' : 'math';

export const MAX_TALK_TURNS = 20;
export const SILENCE_PROMPT_MS = 8_000;
export const MIN_PLAN_STEPS = 2;
export const MAX_PLAN_STEPS = 5;
