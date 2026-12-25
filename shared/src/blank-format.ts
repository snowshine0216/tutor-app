// T112b: answer-format openings and partial answers for longer blanks. Pure.
import { hasZhAsks, missingHasO } from './blank-agree';
import { isPlainToken, isZh, type BlankInfo, type BlankSets, type Parsed } from './blank-parse';
import { findRight } from './blank-right';
import {
  EN_BLANK_WORDS, EN_LEAD_NAV, EN_NO_WORDS, EN_ORDINAL_WORDS, EN_POLITE_PHRASES, EN_Q_TAILS,
  HESITATION_RE, isZhFraming, letterOf, ZH_ASKS_RE, ZH_NO_RE, ZH_ORD_OPENING_RE, ZH_ORDINALS, ZH_PLAIN_OPENINGS, ZH_YES_RE,
} from './blank-words';
import type { BlankReply } from './blank-reply';

type OpeningMatch = { len: number; at?: number; plural?: boolean };
type FormatClause = { open: OpeningMatch; values: readonly string[] };
type FormatEdges = {
  lo: number;
  hi: number;
  leadingYes: boolean;
  leadingNo: boolean;
  hasHesitation: boolean;
  tailQ: boolean;
};

const matchPrefix = (toks: readonly string[], lo: number, hi: number, list: readonly (readonly string[])[]): number =>
  list.find((p) => lo + p.length <= hi && p.every((w, i) => toks[lo + i] === w))?.length ?? 0;

const matchSuffix = (toks: readonly string[], lo: number, hi: number, list: readonly (readonly string[])[]): number =>
  list.find((p) => hi - p.length >= lo && p.every((w, i) => toks[hi - p.length + i] === w))?.length ?? 0;

const matchEnBlankOrLetter = (toks: readonly string[], i: number): OpeningMatch | null => {
  const j = toks[i] === 'the' ? i + 1 : i;
  const ord = EN_ORDINAL_WORDS.get(toks[j] ?? '');
  const k = ord !== undefined ? j + 1 : j;
  const head = toks[k] ?? '';
  const validHead = EN_BLANK_WORDS.has(head) || head === 'letter';
  if (!validHead || toks[k + 1] !== 'is') return null;
  return { len: k + 2 - i, ...(ord !== undefined ? { at: ord } : {}) };
};

const matchEnSpecial = (toks: readonly string[], i: number): OpeningMatch | null => {
  if (toks[i] !== 'the') return null;
  const w1 = toks[i + 1] ?? '';
  if ((w1 === 'blanks' || w1 === 'letters') && toks[i + 2] === 'are') return { len: 3, plural: true };
  const ord = EN_ORDINAL_WORDS.get(w1);
  if (ord !== undefined && toks[i + 2] === 'one' && toks[i + 3] === 'is') return { len: 4, at: ord };
  return null;
};

const matchOpening = (toks: readonly string[], i: number): OpeningMatch | null => {
  const tok = toks[i] ?? '';
  if (ZH_PLAIN_OPENINGS.has(tok)) return { len: 1 };
  const zhOrd = ZH_ORD_OPENING_RE.exec(tok);
  if (zhOrd) return { len: 1, at: ZH_ORDINALS.get(zhOrd[1]!)! };
  const en = matchEnSpecial(toks, i) ?? matchEnBlankOrLetter(toks, i);
  if (en) return en;
  return tok === 'letter' ? { len: 1 } : null;
};

const stepLeftEdge = (toks: readonly string[], e: FormatEdges): FormatEdges | null => {
  if (e.lo >= e.hi) return null;
  const first = toks[e.lo]!;
  if (HESITATION_RE.test(first)) return { ...e, lo: e.lo + 1, hasHesitation: true };
  const pol = matchPrefix(toks, e.lo, e.hi, EN_POLITE_PHRASES);
  if (pol) return { ...e, lo: e.lo + pol };
  if (EN_NO_WORDS.has(first) || ZH_NO_RE.test(first)) return { ...e, lo: e.lo + 1, leadingNo: true };
  const yesLen = matchPrefix(toks, e.lo, e.hi, EN_LEAD_NAV);
  if (yesLen || ZH_YES_RE.test(first)) return { ...e, lo: e.lo + (yesLen || 1), leadingYes: true };
  return null;
};

const stepRightEdge = (toks: readonly string[], e: FormatEdges): FormatEdges | null => {
  if (e.lo >= e.hi) return null;
  const last = toks[e.hi - 1]!;
  if (HESITATION_RE.test(last)) return { ...e, hi: e.hi - 1, hasHesitation: true };
  const pol = matchSuffix(toks, e.lo, e.hi, EN_POLITE_PHRASES);
  if (pol) return { ...e, hi: e.hi - pol };
  const qt = matchSuffix(toks, e.lo, e.hi, EN_Q_TAILS);
  if (qt) return { ...e, hi: e.hi - qt, tailQ: true };
  if (isZh(last) && isZhFraming(last) && !ZH_YES_RE.test(last)) {
    return { ...e, hi: e.hi - 1, hasHesitation: true, tailQ: e.tailQ || ZH_ASKS_RE.test(last) };
  }
  return null;
};

const trimFormatEdges = (toks: readonly string[]): FormatEdges | null => {
  let e: FormatEdges = { lo: 0, hi: toks.length, leadingYes: false, leadingNo: false, hasHesitation: false, tailQ: false };
  while (e.lo < e.hi) {
    const next = stepLeftEdge(toks, e) ?? stepRightEdge(toks, e);
    if (!next) break;
    e = next;
  }
  return e.leadingYes && e.leadingNo ? null : e;
};

const readClauses = (toks: readonly string[], lo: number, hi: number, maxClauses: number): FormatClause[] | null => {
  const clauses: FormatClause[] = [];
  for (let i = lo; i < hi;) {
    const open = matchOpening(toks, i);
    if (!open || i + open.len >= hi || clauses.length >= maxClauses) return null;
    const valStart = i + open.len;
    if (valStart + 1 === hi) return [...clauses, { open, values: [toks[valStart]!] }];
    if (!matchOpening(toks, valStart + 1)) {
      return clauses.length ? null : [{ open, values: toks.slice(valStart, hi) }];
    }
    clauses.push({ open, values: [toks[valStart]!] });
    i = valStart + 1;
  }
  return clauses.length ? clauses : null;
};

const finishLetters = (sets: BlankSets, letters: string, plain: boolean, e: FormatEdges, isQ: boolean, plural = false): BlankReply => {
  const low = letters.toLowerCase();
  const right = sets.plainRight.has(low) || sets.missingLetters.has(low);
  if (isQ) return { kind: 'letters', letters: low, plain: false, asking: true }; // never marked, spoken or typed
  if (right) return { kind: 'right', answer: low };
  if (e.leadingNo) return { kind: 'no', letters: low };
  if (e.leadingYes && !e.hasHesitation) {
    return plural ? { kind: 'letters', letters: low, plain, asking: true } : { kind: 'yes', letters: low };
  }
  return { kind: 'letters', letters: low, plain };
};

const resolvePart = (open: OpeningMatch, ch: string, e: FormatEdges, isQ: boolean): BlankReply => {
  if (e.leadingYes || isQ) return { kind: 'unclear' };
  if (e.leadingNo) return { kind: 'no' };
  return open.at !== undefined ? { kind: 'part', letters: ch, at: open.at } : { kind: 'part', letters: ch };
};

const resolveValues = (sets: BlankSets, vals: readonly string[], size: number, e: FormatEdges, isQ: boolean, plural = false): BlankReply => {
  if (vals.length !== size) return { kind: 'unclear' };
  const mapped = vals.map(letterOf);
  if (!mapped.every((c): c is string => Boolean(c))) return { kind: 'unclear' };
  return finishLetters(sets, mapped.join(''), vals.every(isPlainToken), e, isQ, plural);
};

const resolveSingle = (blank: BlankInfo, sets: BlankSets, p: Parsed, c: FormatClause, e: FormatEdges, isQ: boolean): BlankReply | null => {
  if (c.open.at !== undefined && c.open.at >= p.size) return { kind: 'unclear' };
  if (!isQ) {
    const hit = findRight(blank, c.values, c.values, sets, p.size, missingHasO(sets));
    if (hit) return { kind: 'right', answer: hit };
  }
  if (c.open.plural) return resolveValues(sets, c.values, p.size, e, isQ, true);
  if (c.values.length !== 1) {
    return p.size > 1 && c.open.at === undefined && c.values.length === p.size
      ? resolveValues(sets, c.values, p.size, e, isQ)
      : null;
  }
  const tok = c.values[0]!;
  const ch = letterOf(tok);
  if (!ch) return { kind: 'unclear' };
  if (p.size > 1) return resolvePart(c.open, ch, e, isQ);
  return finishLetters(sets, ch, isPlainToken(tok), e, isQ);
};

const resolveMulti = (sets: BlankSets, size: number, clauses: readonly FormatClause[], e: FormatEdges, isQ: boolean): BlankReply => {
  if (clauses.length !== size) return { kind: 'unclear' };
  const slots = new Array<string>(size);
  let plain = true;
  for (const c of clauses) {
    const at = c.open.at;
    const ch = c.values.length === 1 ? letterOf(c.values[0]!) : undefined;
    if (c.open.plural || at === undefined || at >= size || slots[at] !== undefined || !ch) return { kind: 'unclear' };
    slots[at] = ch;
    if (!isPlainToken(c.values[0]!)) plain = false;
  }
  return finishLetters(sets, slots.join(''), plain, e, isQ);
};

/** Read a reply starting with an English or Chinese answer-format opening. Returns null if no opening matches. */
export const readFormatted = (blank: BlankInfo, sets: BlankSets, p: Parsed): BlankReply | null => {
  if (p.hasRefusal) return null;
  const e = trimFormatEdges(p.tokens);
  if (!e || e.lo >= e.hi || !matchOpening(p.tokens, e.lo)) return null;
  const clauses = readClauses(p.tokens, e.lo, e.hi, p.size);
  if (!clauses) return null;
  const isQ = p.hasQ || hasZhAsks(p.tokens) || e.tailQ;
  return clauses.length === 1
    ? resolveSingle(blank, sets, p, clauses[0]!, e, isQ)
    : resolveMulti(sets, p.size, clauses, e, isQ);
};

const hasTrailingQuestionPhrase = (toks: readonly string[]): boolean =>
  EN_Q_TAILS.some((qt) => toks.length > qt.length && qt.every((w, i) => toks[toks.length - qt.length + i] === w));

/** Read fewer letters than a longer blank takes, said bare without yes/no/question framing. */
export const readBarePart = (sets: BlankSets, p: Parsed): BlankReply | null => {
  if (p.size <= 1 || p.hasRefusal || p.hasLeadingYes || p.hasTrailingYes || p.hasLeadingNo) return null;
  if (p.hasQ || hasZhAsks(p.tokens) || hasTrailingQuestionPhrase(p.tokens)) return null;
  if (!p.core.length || p.core.length >= p.size) return null;
  const hasO = missingHasO(sets);
  const letters = p.core.map((t) => (isPlainToken(t) ? t : (t === 'oh' && hasO ? 'o' : null)));
  if (!letters.every((c): c is string => Boolean(c))) return null;
  return { kind: 'part', letters: letters.join('') };
};
