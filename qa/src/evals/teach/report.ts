// Per-kind summary report so strong maths results cannot hide weak English (SPEC §5).
import type { TeachKind } from '@tutor/shared';
import type { TeachRecordedTalk } from './runner';
import { formatRecordedWaits } from './wait-times';
import { CHECK_NAMES, type CheckedTalk, type TeachCheckName, type TranscriptTurn } from './types';

const KINDS: readonly TeachKind[] = ['math_zh', 'math_en', 'english', 'chinese'];

const countCheck = (talks: readonly CheckedTalk[], name: TeachCheckName) => {
  const results = talks.map((t) => t.checks[name].status);
  return {
    pass: results.filter((s) => s === 'pass').length,
    fail: results.filter((s) => s === 'fail').length,
    unchecked: results.filter((s) => s === 'unchecked').length,
  };
};

const fallbackSummary = (talks: readonly CheckedTalk[]): string => {
  const modelTurns = talks.flatMap((t) =>
    t.transcript.turns.filter((x): x is Extract<TranscriptTurn, { role: 'tutor' }> => x.role === 'tutor' && x.source === 'model'));
  const replaced = modelTurns.filter((x) => x.usedFallback).length;
  return `  model fallbacks: ${replaced} / ${modelTurns.length} model lines replaced`;
};

const kindSection = (kind: TeachKind, talks: readonly CheckedTalk[]): string[] => {
  const mine = talks.filter((t) => t.transcript.kind === kind);
  if (!mine.length) return [];
  const rows = CHECK_NAMES.map((name) => {
    const c = countCheck(mine, name);
    return `  ${name}: ${c.pass} pass, ${c.fail} fail, ${c.unchecked} unchecked`;
  });
  return [`${kind} (${mine.length} talks):`, fallbackSummary(mine), ...rows];
};

const failureLines = (talks: readonly CheckedTalk[]): string[] =>
  talks.flatMap((t) =>
    CHECK_NAMES.flatMap((name) => {
      const res = t.checks[name];
      return res.status === 'fail' ? [`FAIL ${t.transcript.id} [${name}]: ${res.detail ?? ''}`] : [];
    }),
  );

type ReportMetrics = { recording?: readonly TeachRecordedTalk[]; spentCny?: number; cutOffCalls?: number };

export const formatTeachReport = (talks: readonly CheckedTalk[], metrics: ReportMetrics = {}): string => {
  const sections = KINDS.flatMap((k) => kindSection(k, talks));
  const fails = failureLines(talks);
  const head = `Teaching talk eval: ${talks.length} talks, ${fails.length} failure(s)`;
  const limits = metrics.cutOffCalls ? ` (includes ${metrics.cutOffCalls} cut-off calls charged at request limits)` : '';
  const cost = metrics.spentCny === undefined ? [] : [`Actual cost: ¥${metrics.spentCny.toFixed(4)}${limits}`];
  const waits = metrics.recording ? formatRecordedWaits(metrics.recording) : [];
  return [head, ...cost, ...waits, ...sections, ...(fails.length ? ['Failures:', ...fails] : [])].join('\n');
};
