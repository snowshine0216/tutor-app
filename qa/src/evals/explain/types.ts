// Types for the written-explanation eval (T148, docs/SPEC-explain-eval.md).
import type { Check, Entry, Subject } from '@tutor/shared';
import type { RecordedCall } from '../replies';

export type ExplainKind = 'math_zh' | 'math_en' | 'english' | 'chinese';
export type NoteExpect = 'learned' | 'review' | 'none' | 'unrelated';

export type ExplainNoteDef = {
  id: number;
  subject: Subject;
  topic: string;
  state: 'learned' | 'review';
  note: string;
  pitfalls: string;
  telling: boolean;
  /** Distinctive phrase showing the note was used; absent from fixed rules when telling is true. */
  sign: string;
};

export type ExplainCaseDef = {
  id: string;
  kind: ExplainKind;
  subject: Subject;
  question: string;
  student: string;
  correct: string;
  options?: string[];
  skill: string;
  check: Check;
  noteExpect: NoteExpect;
  expectedNoteId: number | null;
  unrelatedNoteIds?: number[];
  mistake: string;
  /** Phrase proving this note was used in the explanation. */
  noteSign: string | null;
  telling: boolean;
};

export type ExplainSheetDef = {
  id: string;
  kind: ExplainKind;
  subject: Subject;
  noteIds: number[];
  cases: ExplainCaseDef[];
};

export type LoadedExplainCases = {
  notes: ExplainNoteDef[];
  sheets: ExplainSheetDef[];
  cases: ExplainCaseDef[];
};

export type PickCallRecord = {
  itemIndex: number;
  caseId: string;
  promptDigest: string;
  calls: RecordedCall[];
};

export type RecordedSheet = {
  id: string;
  subject: Subject;
  model: string;
  effort: string;
  pickCalls: PickCallRecord[];
  explainPromptDigest: string;
  explainCalls: RecordedCall[];
};

export type ExplainRecording = {
  suite: 'explain';
  model: string;
  effort: string;
  sheets: RecordedSheet[];
};

export type FailCheckName = 'note-pick' | 'calc-or-empty' | 'learned-claim' | 'hint-leak';
export type CheckStatus = { ok: boolean; detail?: string };

export type StyleFinding = { check: string; detail: string };
export type RemovedHint = { field: 'hint_zh' | 'hint_en'; text: string; reason: string };

export type CheckedExplainCase = {
  item: ExplainCaseDef;
  sheetId: string;
  foundNoteIds: number[];
  foundNoteStates: Entry['state'][];
  foundNoteTopics: string[];
  explain_zh: string;
  explain_en: string;
  hint_zh: string;
  hint_en: string;
  keptHintZh: string;
  keptHintEn: string;
  checks: Record<FailCheckName, CheckStatus>;
  noteSignFound: boolean | null;
  styleFindings: StyleFinding[];
  removedHints: RemovedHint[];
};

export type ExplainEvalReport = {
  suite: 'explain';
  mode: 'replay' | 'live';
  sha: string;
  dirty: boolean;
  spentCny: number;
  cutOffCalls?: number;
  cases: CheckedExplainCase[];
  problems: string[];
};
