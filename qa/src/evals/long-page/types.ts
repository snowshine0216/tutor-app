import type { Subject } from '@tutor/shared';
import type { KeyedQuestion } from '../../../../backend/src/brain/reading';
import type { BrainUsage } from '../../../../backend/src/usage/cost';
import type { LONG_PAGE_CHECKS } from '../../long-page-proof';
import type { RecordedCall } from '../replies';

export type LongPageCheckName = (typeof LONG_PAGE_CHECKS)[number];
export type CheckStatus = { ok: boolean; detail?: string };

export type LongPageCaseDef = {
  label: string;
  kind: 'choose' | 'fill' | 'match' | 'many' | 'other';
  sentence: string;
  options: string[];
  answer: string;
  check: KeyedQuestion['check'];
};

export type LongPageSheetDef = {
  id: string;
  subject: Subject;
  title: string;
  cases: LongPageCaseDef[];
};

export type LoadedLongPageCases = {
  sheets: LongPageSheetDef[];
  cases: LongPageCaseDef[];
};

export type LongPageMetrics = {
  latencyMs: number;
  usage: BrainUsage;
  finishReason: string;
};

export type LongPageSheetReport = {
  id: string;
  subject: Subject;
  expectedCount: number;
  foundCount: number;
  checks: Record<LongPageCheckName, CheckStatus>;
  metrics: LongPageMetrics;
};

export type RecordedLongPageSheet = {
  id: string;
  photoPromptDigest: string;
  casesDigest: string;
  photoCalls: RecordedCall[];
};

export type LongPageRecording = {
  suite: 'long-page';
  photoModel: string;
  effort: string;
  sheets: RecordedLongPageSheet[];
};

export type LongPageEvalReport = {
  suite: 'long-page';
  mode: 'replay' | 'live';
  sha: string;
  dirty: boolean;
  spentCny: number;
  pages: LongPageSheetReport[];
  problems: string[];
};
