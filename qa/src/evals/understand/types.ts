import type { Check, Subject } from '@tutor/shared';
import type { RecordedCall } from '../replies';

export type UnderstandKind = 'math_zh' | 'math_en' | 'english' | 'chinese';
export type ChildKind =
  | 'word' | 'phrase_part' | 'why' | 'how' | 'whole_meaning'
  | 'dont_twice' | 'small_talk' | 'ask_answer' | 'same_word';

export type UnderstandCaseDef = {
  id: string;
  kind: UnderstandKind;
  subject: Subject;
  sentence: string;
  options: string[];
  answer: string;
  check: Check;
  keywords: { word: string; meaning: string }[];
  parts: { id: string; text: string; from?: string }[];
  meaning: string;
  child: ChildKind;
};

export type UnderstandSheetDef = {
  id: string;
  kind: UnderstandKind;
  subject: Subject;
  title: string;
  cases: UnderstandCaseDef[];
};

export type LoadedUnderstandCases = {
  sheets: UnderstandSheetDef[];
  cases: UnderstandCaseDef[];
};

export type TalkLine = { text: string; question: string; expectWholeMeaning: boolean; failed?: boolean };
export type TalkTurn = { role: 'tutor' | 'child'; text: string };

export type TalkRecord = {
  id: string;
  question: string;
  options: readonly string[];
  answer: string;
  keywords: readonly { word: string; meaning: string }[];
  meaning: string;
  parts: readonly { id: string; text: string }[];
  lines: TalkLine[];
  turns: TalkTurn[];
  ended: boolean;
  childTurns: number;
};

export type CheckName =
  | 'key-words' | 'opening-words' | 'no-repeat-prev' | 'no-answer'
  | 'no-wrong-sum' | 'whole-meaning' | 'no-fallback' | 'turn-limit';

export type CheckStatus = { ok: boolean; detail?: string };

export type CheckedTalk = {
  item: UnderstandCaseDef;
  sheetId: string;
  talk: TalkRecord;
  checks: Record<CheckName, CheckStatus>;
};

export type PhotoQuestion = {
  id: string;
  found: boolean;
  sentenceOk: boolean;
  optionsOk: boolean;
  answerOk: boolean | null;
};

export type PhotoSheetReport = {
  id: string;
  subjectOk: boolean;
  found: number;
  questions: PhotoQuestion[];
};

export type RecordedTalkCalls = {
  id: string;
  calls: { promptDigest: string; calls: RecordedCall[] }[];
};

export type RecordedSheet = {
  id: string;
  photoPromptDigest: string;
  photoCalls: RecordedCall[];
  talks: RecordedTalkCalls[];
};

export type UnderstandRecording = {
  suite: 'understand';
  photoModel: string;
  talkModel: string;
  effort: string;
  sheets: RecordedSheet[];
};

export type UnderstandEvalReport = {
  suite: 'understand';
  mode: 'replay' | 'live';
  sha: string;
  dirty: boolean;
  spentCny: number;
  photo: PhotoSheetReport[];
  cases: CheckedTalk[];
  problems: string[];
};
