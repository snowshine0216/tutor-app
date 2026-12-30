import { readLesson, type KeyedLesson } from '../../../../backend/src/brain/reading';
import { DEFAULT_BRAIN } from '../../../../backend/src/brain/defaults';
import type { BrainDeps } from '../../../../backend/src/brain/call';
import type { BrainProvider, CompleteResult } from '../../../../backend/src/brain/types';
import type { BrainUsage } from '../../../../backend/src/usage/cost';
import type { RecordedCall } from '../replies';
import type { PageImage } from '../understand/pages';
import { digestOf, photoDigest } from '../understand/runner';
import { checkLongPageSheet } from './checks';
import type { LongPageMetrics, LongPageSheetDef, LongPageSheetReport, RecordedLongPageSheet } from './types';

export const casesDigest = (sheet: LongPageSheetDef): string => digestOf(JSON.stringify(sheet));

const zeroUsage = (): BrainUsage => ({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0 });
const addUsage = (a: BrainUsage, b: BrainUsage): BrainUsage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  reasoningTokens: (a.reasoningTokens ?? 0) + (b.reasoningTokens ?? 0),
});

type Captured = { calls: RecordedCall[]; latencyMs: number; usage: BrainUsage; finishReasons: string[] };

const capture = (provider: BrainProvider, bucket: Captured): BrainProvider => ({
  id: provider.id, model: provider.model,
  complete: async (req) => {
    try {
      const r: CompleteResult = await provider.complete(req);
      bucket.calls.push(r);
      bucket.latencyMs += r.latencyMs ?? 0;
      bucket.usage = addUsage(bucket.usage, r.usage ?? zeroUsage());
      bucket.finishReasons.push(r.finishReason ?? 'unknown');
      return r;
    } catch (e) {
      bucket.calls.push({ error: (e as Error).message });
      throw e;
    }
  },
});

const unread = (sheet: LongPageSheetDef): KeyedLesson => ({ id: `unread-${sheet.id}`, subject: sheet.subject, questions: [] });

const depsOf = (provider: BrainProvider, effort: BrainDeps['effort']): BrainDeps =>
  ({ provider, effort, record: () => {}, now: () => new Date() });

export const runSheet = async (
  sheet: LongPageSheetDef, provider: BrainProvider, image: PageImage, effort: BrainDeps['effort'] = DEFAULT_BRAIN.grading.effort,
): Promise<{ recorded: RecordedLongPageSheet; report: LongPageSheetReport }> => {
  const bucket: Captured = { calls: [], latencyMs: 0, usage: zeroUsage(), finishReasons: [] };
  const lesson = await readLesson(depsOf(capture(provider, bucket), effort), image(sheet.id), '').catch(() => unread(sheet));
  const metrics: LongPageMetrics = {
    latencyMs: bucket.latencyMs, usage: bucket.usage, finishReason: bucket.finishReasons.at(-1) ?? 'unknown',
  };
  const recorded: RecordedLongPageSheet = {
    id: sheet.id, photoPromptDigest: photoDigest(), casesDigest: casesDigest(sheet), photoCalls: bucket.calls,
  };
  return { recorded, report: checkLongPageSheet(sheet, lesson, metrics, bucket.finishReasons) };
};

export const runAll = async (
  sheets: readonly LongPageSheetDef[], provider: BrainProvider, image: PageImage, effort: BrainDeps['effort'] = DEFAULT_BRAIN.grading.effort,
) => sheets.reduce<Promise<{ sheets: RecordedLongPageSheet[]; pages: LongPageSheetReport[] }>>(async (accP, sheet) => {
  const acc = await accP;
  const r = await runSheet(sheet, provider, image, effort);
  return { sheets: [...acc.sheets, r.recorded], pages: [...acc.pages, r.report] };
}, Promise.resolve({ sheets: [], pages: [] }));
