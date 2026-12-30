// Types for the teaching-talk eval (T149, docs/SPEC-teaching-talk.md §5).
import type { Entry, TeachItem, TeachKind, TeachNote, TeachPlan } from '@tutor/shared';

export type NoteExpect = 'learned' | 'review' | 'none' | 'unrelated';

export type ChildProfile =
  | 'always_right'
  | 'does_not_understand_en'
  | 'wrong_once'
  | 'stuck_one_step'
  | 'ack_only'
  | 'interrupts_why'
  | 'off_topic'
  | 'early_final'
  | 'silent';

export type ChildIntent =
  | 'right' | 'wrong' | 'unclear' | 'dont_know' | 'dont_understand'
  | 'ack_only' | 'question' | 'off_topic' | 'early_final' | 'silence'
  | 'hint_right' | 'closing_reply' | 'how_reply';

export type TeachCaseSpec = {
  id: string;
  kind: TeachKind;
  question: string;
  studentAnswer: string;
  correctAnswer: string;
  options?: readonly string[];
  acceptedAnswers?: readonly string[];
  check?: TeachItem['check'];
  noteIds: readonly number[];
  expectedNoteId: number | null;
  noteExpect: NoteExpect;
  children: readonly [ChildProfile, ChildProfile];
};

export type TeachTalkSpec = {
  id: string;
  caseId: string;
  kind: TeachKind;
  child: ChildProfile;
  noteExpect: NoteExpect;
  expectedNoteId: number | null;
  notePool: readonly Entry[];
  item: TeachItem;
};

export type TranscriptTurn =
  | {
    role: 'tutor';
    text: string;
    stepIndex: number;
    reason?: string;
    source?: 'plan' | 'model';
    usedFallback?: boolean;
    modelSpeech?: { sentence: string | null; question: string; raw?: string };
    fallbackProblems?: readonly string[];
    language?: 'en' | 'zh';
  }
  | { role: 'child'; text: string; stepIndex: number; event: ChildIntent; expectedStep?: number };

export type LookupTrace = { trigger: 'miss_twice' | 'question'; query: string; turnIndex: number };

export type TalkTranscript = {
  id: string;
  caseId: string;
  kind: TeachKind;
  child: ChildProfile;
  noteExpect: NoteExpect;
  expectedNoteId: number | null;
  foundNoteId: number | null;
  item: TeachItem;
  plan: TeachPlan;
  planProblems?: readonly string[];
  finalStatus?: string;
  turns: readonly TranscriptTurn[];
  lookups: readonly LookupTrace[];
};

export type CheckResult = { status: 'pass' | 'fail' | 'unchecked'; detail?: string };

export const CHECK_NAMES = [
  'plan-valid',
  'spoken-safety',
  'note-fit',
  'look-again',
  'no-learned-claim',
  'turn-shape',
  'calc-and-leak',
  'no-whole-translation',
  'no-skipped-step',
  'right-advances',
  'ends',
  'closing-earned',
  'no-scolding',
  'clear-reply',
  'interruption-returns',
] as const;

export type TeachCheckName = (typeof CHECK_NAMES)[number];
export type TalkCheckMap = Record<TeachCheckName, CheckResult>;
export type CheckedTalk = { transcript: TalkTranscript; checks: TalkCheckMap };

export type LoadedTeachCases = {
  notes: readonly (TeachNote & { subject: 'math' | 'english' | 'chinese' })[];
  cases: readonly TeachCaseSpec[];
  items: readonly TeachItem[];
};
