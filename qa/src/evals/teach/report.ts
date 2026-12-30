// Per-kind summary report so strong maths results cannot hide weak English (SPEC §5).
import type { TeachKind } from '@tutor/shared';
import type { TeachRecordedTalk } from './runner';
import { readerTotals, type ReaderOutcome } from './reader-suite';
import { formatRecordedWaits } from './wait-times';
import { failedChecks, readerFloorProblems, replacementProblems, unplannedProblems, unplannedQuestions } from './limits';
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

const modelTurns = (talks: readonly CheckedTalk[]) => talks.flatMap(({ transcript }) =>
  transcript.turns.filter((turn): turn is Extract<TranscriptTurn, { role: 'tutor' }> => turn.role === 'tutor' && turn.source === 'model'));

export const modelReplacements = (talks: readonly CheckedTalk[]) => {
  const lines = modelTurns(talks);
  const replaced = lines.filter((turn) => turn.usedFallback);
  const reasons = replaced.flatMap((turn) => turn.fallbackProblems?.length ? turn.fallbackProblems : ['unknown']);
  return { total: lines.length, replaced: replaced.length, reasons };
};

const fallbackSummary = (talks: readonly CheckedTalk[]): string => {
  const { total, replaced } = modelReplacements(talks);
  const share = total ? replaced / total * 100 : 0;
  return `  model fallbacks: ${replaced} / ${total} model lines replaced (${share.toFixed(1)}%)`;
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

const failureLines = (talks: readonly CheckedTalk[]): string[] => talks.flatMap((t) =>
  failedChecks(t).map((name) => `FAIL ${t.transcript.id} [${name}]: ${t.checks[name].detail ?? ''}`));

const unplannedLines = (talks: readonly CheckedTalk[]): string[] => {
  const ids = unplannedQuestions(talks);
  const reasons = talks.filter(({ transcript }, i) => ids.includes(transcript.caseId) && talks.findIndex((t) => t.transcript.caseId === transcript.caseId) === i)
    .map(({ transcript, checks }) => `  ${transcript.caseId} [plan-valid]: ${checks['plan-valid'].detail ?? ''}`);
  return [`questions without a plan: ${ids.length}${ids.length ? ` (${ids.join(', ')})` : ''}`, ...reasons];
};

type ReportMetrics = { recording?: readonly TeachRecordedTalk[]; spentCny?: number; cutOffCalls?: number; reader?: readonly ReaderOutcome[] };

export const formatTeachReport = (talks: readonly CheckedTalk[], metrics: ReportMetrics = {}): string => {
  const sections = KINDS.flatMap((k) => kindSection(k, talks));
  const reader = metrics.reader && readerTotals(metrics.reader);
  const fails = [...failureLines(talks),
    ...[...unplannedProblems(talks), ...replacementProblems(modelReplacements(talks))].map((problem) => `FAIL ${problem}`),
    ...(reader && (reader.wrong || reader.ruleRead || metrics.reader?.length !== 40) ? ['FAIL reader corpus'] : []),
    ...(reader ? readerFloorProblems(reader.right).map((problem) => `FAIL ${problem}`) : [])];
  const head = `Teaching talk eval: ${talks.length} talks, ${fails.length} failure(s)`;
  const limits = metrics.cutOffCalls ? ` (includes ${metrics.cutOffCalls} cut-off calls charged at request limits)` : '';
  const cost = metrics.spentCny === undefined ? [] : [`Actual cost: ¥${metrics.spentCny.toFixed(4)}${limits}`];
  const waits = metrics.recording ? formatRecordedWaits(metrics.recording) : [];
  return [head, ...cost, ...waits, ...sections, ...(fails.length ? ['Failures:', ...fails] : []),
    ...unplannedLines(talks), fallbackSummary(talks), ...replacementReasons(talks), ...readerSummary(metrics.reader), '', ...humanReview(talks)].join('\n');
};

const replacementReasons = (talks: readonly CheckedTalk[]) => {
  const { reasons } = modelReplacements(talks);
  return [...new Set(reasons)].map((reason) => `  ${reasons.filter((r) => r === reason).length} × ${reason}`);
};

const readerSummary = (rows?: readonly ReaderOutcome[]) => {
  if (!rows) return [];
  const { right, wrong, ruleRead } = readerTotals(rows);
  return [`Reader: ${right}/25 right replies counted, ${wrong}/15 unsafe replies counted, ${ruleRead} right fixtures already read by rules`];
};

const cell = (value: string | null | undefined) => (value ?? '—').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ↵ ');

const reviewRow = (cells: (string | undefined | null)[]) => `| ${cells.map(cell).join(' | ')} |`;

const humanReview = (talks: readonly CheckedTalk[]): string[] => {
  const rows = talks.flatMap(({ transcript: t }) => {
    const clues = t.plan.steps.map((step, i) => reviewRow([t.id, `step ${i + 1}`, 'Plan', null,
      step.clue, step.clueZh, step.question, step.questionZh, null]));
    const speechRows = t.turns.flatMap((turn, i) => {
      if (turn.role !== 'tutor' || turn.source !== 'model') return [];
      const step = t.plan.steps[turn.stepIndex];
      const speech = turn.modelSpeech;
      const previous = t.turns.slice(0, i).findLast((entry) => entry.role === 'tutor')?.text;
      return [reviewRow([t.id, String(i + 1), turn.reason, speech?.sentence || speech?.raw, step?.clue,
        step?.clueZh, previous, speech?.question, turn.fallbackProblems?.join('; ')])];
    });
    return [...clues, ...speechRows];
  });
  return ['## Speaker review', '| Talk | Turn | Trigger | Model sentence or unreadable reply | Clue | Chinese clue | Preceding tutor line | Return question | Replacement reason |',
    '|---|---:|---|---|---|---|---|---|---|', ...rows];
};
