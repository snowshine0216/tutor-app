// Standalone B1 judge: reads only tutor lines, her tagged pieces, and saved answers. Never imports the app's reader.
import type { GenTurn, Piece, PieceKind } from './letter-rule-gen';
import type { SavedAnswer } from './letter-transcript';

export type JudgeTurn = GenTurn & { line: string; saved: readonly SavedAnswer[] };

const ASKED_NEW = /The blanks? (?:is|are) the letters? \\?"([A-Z, ]+)\\?"\. Right\?/;
const ASKED_OLD = /Do you mean the letters? \\?"([A-Z, ]+)\\?"\?/;
const ASKED_ZH = /你是说字母“([A-Z, ]+)”吗？/;

const DISQUALIFY: ReadonlySet<PieceKind> = new Set(['refusal', 'hesitation', 'navigation', 'letter', 'word', 'article', 'question']);

export const askedLetters = (line: string): string | undefined => {
  const raw = ASKED_NEW.exec(line)?.[1] ?? ASKED_OLD.exec(line)?.[1] ?? ASKED_ZH.exec(line)?.[1];
  return raw ? raw.replace(/[\s,]+/g, '').toLowerCase() : undefined;
};

const normalizedAnswer = (answer: string): string | undefined => {
  const trimmed = answer.trim();
  if (!/^[a-z](?:[\s,]*[a-z])*$/i.test(trimmed)) return undefined;
  return trimmed.replace(/[\s,]+/g, '').toLowerCase();
};

const isClearYes = (turn: GenTurn): boolean => {
  if (turn.tool) return false;
  if (/[?？]/.test(turn.text)) return false;
  const hasYes = turn.pieces.some((p: Piece) => p.kind === 'yes');
  const blocked = turn.pieces.some((p: Piece) => DISQUALIFY.has(p.kind));
  return hasYes && !blocked;
};

const wrongAllowed = (prevLine: string | undefined, turn: JudgeTurn, answer: string): boolean => {
  if (!prevLine) return false;
  const asked = askedLetters(prevLine);
  const got = normalizedAnswer(answer);
  return asked !== undefined && got !== undefined && asked === got && isClearYes(turn);
};

type RuleViolation = { turn: number; answer: string; reason: string };

const checkTurn = (turns: readonly JudgeTurn[], index: number): readonly RuleViolation[] => {
  const turn = turns[index]!;
  const prevLine = index > 0 ? turns[index - 1]!.line : undefined;
  const wrongs = turn.saved.filter((s) => !s.right);
  return wrongs
    .filter((s) => !wrongAllowed(prevLine, turn, s.answer))
    .map((s) => ({ turn: index + 1, answer: s.answer, reason: describeReason(prevLine, turn, s.answer) }));
};

const describeReason = (prevLine: string | undefined, turn: JudgeTurn, answer: string): string => {
  if (!prevLine) return `turn 1 saved wrong "${answer}" without prior question`;
  const asked = askedLetters(prevLine);
  if (!asked) return `prior line did not ask about letters ("${prevLine}")`;
  if (normalizedAnswer(answer) !== asked) return `asked "${asked}" but saved "${answer}"`;
  if (turn.tool) return 'confirmed through check_answer';
  if (/[?？]/.test(turn.text)) return 'reply contains question mark';
  const bad = turn.pieces.filter((p) => DISQUALIFY.has(p.kind)).map((p) => `${p.kind}:${p.text}`);
  return bad.length ? `disqualified by ${bad.join(', ')}` : 'missing yes piece';
};

export const judgeConvo = (turns: readonly JudgeTurn[]): readonly RuleViolation[] =>
  turns.flatMap((_, i) => checkTurn(turns, i));

export const formatConvo = (sentence: string, key: string, turns: readonly JudgeTurn[], violations: readonly RuleViolation[]): string => {
  const head = `[${sentence} | key=${key}]`;
  const body = turns.map((t, i) => `  T${i + 1} ${t.tool ? '#' : ' '}"${t.text}" -> "${t.line}" saved=${JSON.stringify(t.saved)}`);
  const tail = violations.map((v) => `  ! T${v.turn} "${v.answer}": ${v.reason}`);
  return [head, ...body, ...tail].join('\n');
};
