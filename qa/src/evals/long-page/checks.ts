import { truthOf } from '@tutor/shared';
import type { KeyedLesson } from '../../../../backend/src/brain/reading';
import { LONG_PAGE_CHECKS } from '../../long-page-proof';
import type { CheckStatus, LongPageCheckName, LongPageMetrics, LongPageSheetDef, LongPageSheetReport } from './types';

// Whitespace and full-width forms (e.g. ＋, －, ＝, ＞, ＜, full-width digits/punctuation) do not count as differences.
export const normalizeText = (text: string): string =>
  text
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/_{2,}/g, '___') // how long a printed blank is does not matter
    .replace(/\s+/g, '')
    .trim();

const status = (bad: readonly string[]): CheckStatus =>
  bad.length ? { ok: false, detail: bad.slice(0, 5).join('; ') } : { ok: true };

const checkOrder = (sheet: LongPageSheetDef, lesson: KeyedLesson): CheckStatus => {
  const want = sheet.cases.map((c) => c.label);
  const got = lesson.questions.map((q) => q.label ?? '');
  const exact = want.length === got.length && want.every((label, i) => got[i] === label);
  return exact ? { ok: true } : { ok: false, detail: `expected [${want.join(',')}] got [${got.join(',')}]` };
};

const checkSentences = (sheet: LongPageSheetDef, lesson: KeyedLesson): CheckStatus => {
  const bad = sheet.cases.flatMap((item) => {
    const got = lesson.questions.find((q) => q.label === item.label);
    if (!got) return [`#${item.label} missing`];
    return normalizeText(got.sentence) === normalizeText(item.sentence) ? [] : [`#${item.label} differs`];
  });
  return status(bad);
};

const checkOptions = (sheet: LongPageSheetDef, lesson: KeyedLesson): CheckStatus => {
  const bad = sheet.cases.flatMap((item) => {
    const got = lesson.questions.find((q) => q.label === item.label);
    if (!got) return [`#${item.label} missing`];
    const same = got.options.length === item.options.length
      && item.options.every((opt, i) => normalizeText(got.options[i] ?? '') === normalizeText(opt));
    return same ? [] : [`#${item.label} options differ`];
  });
  return status(bad);
};

const checkNoInvented = (sheet: LongPageSheetDef, lesson: KeyedLesson): CheckStatus => {
  const want = new Set(sheet.cases.map((c) => c.label));
  const extra = lesson.questions.map((q) => q.label ?? '').filter((label) => !want.has(label));
  return status(extra.map((label) => `unexpected #${label}`));
};

const checkCalculator = (sheet: LongPageSheetDef, lesson: KeyedLesson): CheckStatus => {
  const bad = sheet.cases.filter((c) => c.check.kind !== 'none').flatMap((item) => {
    const got = lesson.questions.find((q) => q.label === item.label);
    const truth = truthOf(item.check);
    if (!got) return [`#${item.label} missing`];
    const ok = truth !== null && String(truth) === item.answer && got.answer === item.answer;
    return ok ? [] : [`#${item.label} got "${got.answer}" expected "${item.answer}"`];
  });
  return status(bad);
};

export const checkLongPageSheet = (
  sheet: LongPageSheetDef, lesson: KeyedLesson, metrics: LongPageMetrics, finishReasons: readonly string[],
): LongPageSheetReport => {
  const cut = finishReasons.filter((r) => r === 'length');
  const skipped = lesson.skipped ?? [];
  const checks: Record<LongPageCheckName, CheckStatus> = {
    order: checkOrder(sheet, lesson),
    sentences: checkSentences(sheet, lesson),
    options: checkOptions(sheet, lesson),
    'no-invented': checkNoInvented(sheet, lesson),
    subject: lesson.subject === sheet.subject ? { ok: true } : { ok: false, detail: `got ${lesson.subject}, want ${sheet.subject}` },
    calculator: checkCalculator(sheet, lesson),
    'not-cut-off': cut.length ? { ok: false, detail: 'finishReason=length' } : { ok: true },
    'no-skipped': skipped.length ? { ok: false, detail: `skipped: ${skipped.join(', ')}` } : { ok: true },
  };
  return { id: sheet.id, subject: sheet.subject, expectedCount: sheet.cases.length, foundCount: lesson.questions.length, checks, metrics };
};

export const longPageProblems = (pages: readonly LongPageSheetReport[], expectedCount = 2): string[] => {
  const missing = pages.length === expectedCount ? [] : [`expected ${expectedCount} pages, got ${pages.length}`];
  const failed = pages.flatMap((page) =>
    LONG_PAGE_CHECKS.filter((name) => !page.checks[name].ok)
      .map((name) => `${page.id} [${name}]: ${page.checks[name].detail ?? 'failed'}`));
  return [...missing, ...failed];
};
