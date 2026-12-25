// Standalone B1 judge: reads only tutor lines, her tagged pieces, and saved answers. Never imports the app's reader.
import type { GenTurn, Piece, PieceKind } from './letter-rule-gen';
import type { SavedAnswer } from './letter-transcript';

export type JudgeTurn = GenTurn & { line: string; saved: readonly SavedAnswer[] };

const NON_WORD = '[^\\p{L}\\p{N}]';
const GAP_NON_WORD = '[^\\p{L}\\p{N}.!?。！？\\r\\n]';
const NON_WORD_RE = /[^\p{L}\p{N}]+/gu;
const SENTENCE_START = `(?:^${NON_WORD}*|[.!?。！？\\r\\n]${GAP_NON_WORD}*)`;
const ASKED_END = new RegExp(
  `${SENTENCE_START}the${NON_WORD}+blanks?${NON_WORD}+(?:is|are)${NON_WORD}+the${NON_WORD}+letters?${NON_WORD}+([a-z](?:${NON_WORD}+[a-z])*)${NON_WORD}+right${NON_WORD}*$`,
  'iu',
);
const QUESTION_MARK_RE = /[?？⁇⁈⁉‽]/;
const THINK_YES_RE = /\bi\s+think\b/i;

const DISQUALIFY: ReadonlySet<PieceKind> = new Set(['refusal', 'hesitation', 'doubt', 'navigation', 'letter', 'word', 'article', 'question']);

const exactPrompt = (letters: string): string => {
  const up = letters.toUpperCase();
  return up.length > 1
    ? `The blanks are the letters "${[...up].join(', ')}". Right?`
    : `The blank is the letter "${up}". Right?`;
};

const promptRe = (letters: string): RegExp => {
  const body = (exactPrompt(letters).match(/[\p{L}\p{N}]+/gu) ?? []).join(`${NON_WORD}+`);
  return new RegExp(`${SENTENCE_START}${body}${NON_WORD}*$`, 'iu');
};

export const askedLetters = (line: string): string | undefined => {
  const match = ASKED_END.exec(line);
  if (!match?.[1]) return undefined;
  const letters = match[1].replace(NON_WORD_RE, '').toLowerCase();
  return promptRe(letters).test(line) ? letters : undefined;
};

const normalizedAnswer = (answer: string): string | undefined => {
  const trimmed = answer.trim();
  if (!/^[a-z](?:[\s,]*[a-z])*$/i.test(trimmed)) return undefined;
  return trimmed.replace(/[\s,]+/g, '').toLowerCase();
};

const isOhPiece = (p: Piece): boolean => p.kind === 'letter' && (p.text.toLowerCase() === 'oh' || p.text.toLowerCase() === 'o');

const dropOhPieces = (pieces: readonly Piece[], asked: string): readonly Piece[] => {
  if (asked.includes('o')) return pieces;
  const trim = (xs: readonly Piece[]): readonly Piece[] =>
    (xs.length > 1 && isOhPiece(xs[0]!) && xs.slice(1).some((u) => u.kind === 'yes') ? trim(xs.slice(1)) : xs);
  const lead = trim(pieces);
  return lead.filter((p, i) => !(p.kind === 'letter' && p.text.toLowerCase() === 'oh'
    && i > 0 && i < lead.length - 1 && lead[i - 1]!.kind === 'yes' && lead[i + 1]!.kind === 'yes'));
};

const blockingPieces = (turn: GenTurn, asked: string): readonly Piece[] => {
  const rest = dropOhPieces(turn.pieces, asked);
  const isLetterLike = (p: Piece) => p.kind === 'letter' || (p.kind === 'article' && p.text.toLowerCase() === 'a');
  const letterPieces = rest.filter(isLetterLike);
  const lettersOk = letterPieces.length > 0 && letterPieces.map((p) => p.letter ?? p.text.toLowerCase()).join('').toLowerCase() === asked;
  return rest.filter((p) => DISQUALIFY.has(p.kind) && !(isLetterLike(p) && lettersOk));
};

const isClearYes = (turn: GenTurn, asked: string): boolean =>
  !turn.tool && !QUESTION_MARK_RE.test(turn.text) && !THINK_YES_RE.test(turn.text)
  && turn.pieces.some((p: Piece) => p.kind === 'yes')
  && blockingPieces(turn, asked).length === 0;

const wrongAllowed = (prevLine: string | undefined, turn: JudgeTurn, answer: string): boolean => {
  if (!prevLine) return false;
  const asked = askedLetters(prevLine);
  const got = normalizedAnswer(answer);
  return asked !== undefined && got !== undefined && asked === got && isClearYes(turn, asked);
};

type RuleViolation = { turn: number; answer: string; reason: string };

const lastTutorLine = (turns: readonly JudgeTurn[], index: number): string | undefined => {
  for (let i = index - 1; i >= 0; i--) {
    if (turns[i]!.line) return turns[i]!.line;
  }
  return undefined;
};

const checkTurn = (turns: readonly JudgeTurn[], index: number): readonly RuleViolation[] => {
  const turn = turns[index]!;
  const prevLine = lastTutorLine(turns, index);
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
  if (QUESTION_MARK_RE.test(turn.text)) return 'reply contains question mark';
  if (THINK_YES_RE.test(turn.text)) return 'reply contains doubt framing';
  const bad = blockingPieces(turn, asked).map((p) => `${p.kind}:${p.text}`);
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
