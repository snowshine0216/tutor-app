// Deterministic math checking, ported from reference/prototype.html. The AI verdict never overrides these.
import type { Check, Cmp, GradedItem, PracticeItem } from './types';
import { samePinyin } from './pinyin';
import { withoutAnswerHints } from './hint';
import { chineseToNum } from './numerals';
import { verifyRepresentation } from './representation';
import { displayedAnswerAgrees } from './practice-question';

const cleanExpr = (src: string) =>
  src.replace(/[×xX*]/g, '*').replace(/[÷/]/g, '/').replace(/[−－]/g, '-').replace(/＋/g, '+')
    .replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, '');

const parse = (s: string): number => {
  let i = 0; // parser cursor, local to this call
  const num = () => {
    const m = s.slice(i).match(/^\d+(\.\d+)?/);
    if (!m) throw new Error('number expected');
    i += m[0].length;
    return Number(m[0]);
  };
  const fac = (): number => {
    if (s[i] === '(') { i++; const v = add(); if (s[i++] !== ')') throw new Error(') expected'); return v; }
    if (s[i] === '-') { i++; return -fac(); }
    return num();
  };
  const mul = (): number => {
    let v = fac();
    while (s[i] === '*' || s[i] === '/') { const op = s[i++]; const r = fac(); v = op === '*' ? v * r : v / r; }
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const r = mul(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  const v = add();
  if (i !== s.length) throw new Error('trailing input');
  return v;
};

export const evalExpr = (src: unknown): number | null => {
  const s = cleanExpr(String(src ?? ''));
  if (!s) return null;
  try {
    const v = parse(s);
    return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  } catch {
    return null;
  }
};

export const toNum = (a: unknown): number | null => {
  const s = String(a ?? '').trim();
  const m = s.match(/-?\d+(\.\d+)?/);
  if (m) return Number(m[0]);
  const zh = s.match(/[零〇一二两三四五六七八九十百]+/);
  return zh ? chineseToNum(zh[0]) : null;
};

export const normCmp = (s: unknown): Cmp | null => {
  const t = String(s ?? '');
  if (/[>＞]|大于/.test(t)) return '>';
  if (/[<＜]|小于/.test(t)) return '<';
  if (/[=＝]|等于/.test(t)) return '=';
  return null;
};

export const norm = (s: unknown) =>
  String(s ?? '').trim().toLowerCase().replace(/[.!?。！？,，]/g, '').replace(/\s+/g, ' ');

export const truthOf = (c: Check | undefined): number | Cmp | null => {
  if (!c) return null;
  if (c.kind === 'arith') return evalExpr(c.expr);
  if (c.kind === 'representation') return evalExpr(c.target);
  if (c.kind !== 'compare') return null;
  const l = evalExpr(c.left), r = evalExpr(c.right);
  if (l === null || r === null) return null;
  return l > r ? '>' : l < r ? '<' : '=';
};

const isRight = (c: Check, student: string, truth: number | Cmp) =>
  c.kind === 'arith' ? toNum(student) === truth : normCmp(student) === truth;

// Only reached for written answers: blanks return earlier in verifyItem (T55: the 'blank' branch here could never run).
const wrongType = (it: GradedItem) => it.error_type || 'careless';

// Grade 1 maths only has whole numbers ≥ 0. Anything else means the model wrote the wrong formula
// (2026-12-10: "(19-7-1)÷2" = 5.5 for a 移多补少 word problem), so the calculator must not use it.
export const plausible = (truth: number | Cmp): boolean => typeof truth !== 'number' || (Number.isInteger(truth) && truth >= 0);

const isBlank = (s: unknown) => String(s ?? '').trim() === '';

// "19-7=12" → true; "19-7=11" → false; not an equation → null.
export const equationTrue = (s: unknown): boolean | null => {
  const sides = String(s ?? '').replace(/＝/g, '=').split('=');
  if (sides.length !== 2) return null;
  const l = evalExpr(sides[0]), r = evalExpr(sides[1]);
  return l === null || r === null ? null : Math.abs(l - r) < 1e-9;
};

const verifyEquation = (it: GradedItem): GradedItem => {
  const ok = equationTrue(it.student_answer);
  if (ok === null) return it;
  // Arithmetic is true; whether it is the right step stays the model's call — unless the calculator itself had
  // overturned the model's ✓ on an earlier (mis)reading, in which case the corrected reading restores it.
  if (ok) return it.calcFixed && !it.is_correct ? { ...it, verified: true, is_correct: true, calcFixed: false, error_type: '' } : { ...it, verified: true };
  return { ...it, verified: true, is_correct: false, calcFixed: it.is_correct ? true : it.calcFixed, error_type: 'careless' };
};

const verifyMatch = (it: GradedItem): GradedItem => {
  if (it.check?.kind !== 'match') return it;
  const answer = String(it.student_answer ?? '').trim().toLowerCase();
  const expected = it.check.expected.trim().toLowerCase();
  if (!/^[a-z]$/.test(expected) || (answer && !/^[a-z]$/.test(answer))) return { ...it, suspect: true };
  if (!answer) return { ...it, is_correct: false, error_type: 'blank', correct_answer: expected };
  const ok = answer === expected;
  return { ...it, suspect: false, verified: true, is_correct: ok, correct_answer: expected, error_type: ok ? '' : 'reading' };
};

const DECIMAL = /\d+\.\d+/;

const computable = (c: Check | undefined) => c?.kind === 'arith' || c?.kind === 'compare';

export const verifyItem = (input: GradedItem): GradedItem => {
  const it = input.error_type === 'none' ? { ...input, error_type: '' } : { ...input };
  const representation = verifyRepresentation(it, evalExpr, toNum);
  if (representation) return representation;
  if (it.check?.kind === 'match') return verifyMatch(it);
  const truth = truthOf(it.check);
  // The model's formula can't be computed, or gives no Grade 1 answer: never keep its verdict — a grown-up looks.
  if (truth === null && computable(it.check)) return { ...it, suspect: true };
  if (truth === null && DECIMAL.test(String(it.correct_answer ?? ''))) return { ...it, suspect: true };
  if (truth !== null && !plausible(truth)) return { ...it, suspect: true };
  if (isBlank(it.student_answer)) {
    return { ...it, is_correct: false, error_type: 'blank', correct_answer: truth !== null ? String(truth) : it.correct_answer };
  }
  if (it.check?.kind === 'equation') return verifyEquation(it);
  if (truth === null && !it.is_correct && acceptedOf(it).some((k) => matchesKey(it.student_answer, k)) && norm(it.student_answer) !== '') {
    return { ...it, is_correct: true, error_type: '' };
  }
  if (truth === null || !it.check) return it;
  const ok = isRight(it.check, it.student_answer, truth);
  return {
    ...it,
    correct_answer: String(truth),
    verified: true,
    is_correct: ok,
    calcFixed: Boolean(it.is_correct) !== ok ? true : it.calcFixed,
    error_type: ok ? '' : wrongType(it),
  };
};

export const rightAnswer = (it: Pick<PracticeItem, 'answer' | 'check'>, val: string): boolean => {
  const kind = it.check?.kind;
  if (kind === 'arith') return toNum(val) !== null && toNum(val) === toNum(it.answer);
  if (kind === 'compare') return normCmp(val) === it.answer;
  return answerKeyMatch(val, it.answer);
};

const matchesKey = (answer: string, key: string) => norm(answer) === norm(key) || samePinyin(answer, key);
const TONED = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/;
const LATIN = /^[\x20-\x7e]+$/;

/** The model's accepted_answers that may count as the same answer (R48, review #2): never another printed choice, and
 *  never a plain-Latin form of a toned pinyin key (a missing tone mark stays wrong). */
export const acceptedOf = (it: { correct_answer: string; accepted_answers?: string[]; options?: string[] }): string[] => {
  const others = (it.options ?? []).filter((o) => !matchesKey(o, it.correct_answer)).map(norm);
  return (it.accepted_answers ?? []).filter((k) => norm(k) !== '' && !others.includes(norm(k))
    && !(TONED.test(it.correct_answer) && LATIN.test(k)));
};

// A non-maths answer against the answer key: same text, the same pinyin written another way (shu4 = shù), or one of the
// accepted forms the instruction lists in its other language (大小 for size, B1).
export const answerKeyMatch = (answer: string, key: string, accepted: readonly string[] = []): boolean =>
  norm(answer) !== '' && [key, ...accepted].some((k) => matchesKey(answer, k));

// The model's own answer must match the calculator; a blank model answer defers to the calculator.
const agrees = (answer: unknown, truth: number | Cmp): boolean => {
  if (answer === undefined || answer === null || String(answer).trim() === '') return true;
  return typeof truth === 'number' ? toNum(answer) === truth : normCmp(answer) === truth;
};

type RawPractice = Partial<Omit<PracticeItem, 'choices'>> & { level: number; choices?: unknown };

export const fixItem = (x: RawPractice): PracticeItem | null => {
  if (!x.q_zh && !x.q_en) return null;
  const truth = truthOf(x.check);
  if (truth !== null && !plausible(truth)) return null;
  if (truth !== null && !agrees(x.answer, truth)) return null; // broken question or formula: never show a wrong key
  const answer = String(truth ?? x.answer ?? '');
  if (![x.q_zh, x.q_en].every((q) => displayedAnswerAgrees(q ?? '', answer, evalExpr))) return null;
  const choices = Array.isArray(x.choices) ? x.choices.map(String) : [];
  return withoutAnswerHints({ // T53c: a hint never gives the answer away
    ...x,
    q_zh: x.q_zh ?? '',
    q_en: x.q_en ?? '',
    answer,
    choices: choices.length && !choices.includes(answer) ? [...choices, answer] : choices,
  });
};

// SPEC §4.1: readings below this confidence are shown yellow and confirmed before marking.
export const CONFIRM_BELOW = 0.75;
export const needsConfirm = (it: { read_confidence?: number }): boolean => (it.read_confidence ?? 0) < CONFIRM_BELOW;

// What the child sees: ✓ right, ✗ wrong, grey "not written yet", or "?" for a grown-up.
export type ItemStatus = 'right' | 'wrong' | 'blank' | 'suspect';
export const itemStatus = (it: GradedItem): ItemStatus =>
  it.suspect ? 'suspect' : isBlank(it.student_answer) ? 'blank' : it.is_correct ? 'right' : 'wrong';
